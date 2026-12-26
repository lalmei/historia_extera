using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Something that happened to a realm, and that a law, a feast or a saying can grow from.</summary>
/// <param name="Name">What it was, as <see cref="WayLines"/> asks for it.</param>
/// <param name="EventId">The entry of the chronicle, or -1 for what the country itself is.</param>
/// <param name="FoeId">The other realm in it, friend or foe.</param>
/// <param name="What">A good, a beast or a trade, by the name the language files use.</param>
/// <param name="Weight">How large it was beside others of its kind.</param>
internal sealed record WayFact(
    string Name, int EventId, int Year, int Day, EntityId PlaceId, EntityId WhoId, EntityId FoeId, string? What, int Weight,
    string? Season = null);

/// <summary>What <see cref="Ways"/> reads off the chronicle, realm by realm.</summary>
internal sealed class WayFacts
{
    /// <summary>Of one kind of fact, one in so many years is enough.</summary>
    private const int Period = 150;

    private readonly WorldState _world;
    private readonly List<WayFact>[] _facts;
    private readonly List<Upheaval>[] _upheavals;
    private readonly List<(int From, int To, EntityId Who)>[] _reigns;
    private readonly DetMap<EntityId, (int Year, int EventId)> _left = new();
    private readonly bool _free;

    /// <summary>What may have undone an older law.</summary>
    internal sealed record Upheaval(string Name, int Year, int EventId, EntityId WhoId, EntityId PlaceId);

    private WayFacts(WorldState world)
    {
        _world = world;
        _free = world.Config.Features.HasFlag(WorldFeatures.FreePeoples);
        int realms = world.Civilizations.Count;
        _facts = new List<WayFact>[realms];
        _upheavals = new List<Upheaval>[realms];
        _reigns = new List<(int, int, EntityId)>[realms];
        for (int i = 0; i < realms; i++)
        {
            _facts[i] = new List<WayFact>();
            _upheavals[i] = new List<Upheaval>();
            _reigns[i] = new List<(int, int, EntityId)>();
        }
    }

    internal static WayFacts Of(WorldState world)
    {
        var made = new WayFacts(world);
        made.ReadReigns();
        foreach (HistoryEvent entry in world.Chronicle.Events) made.Read(entry);
        made.ReadCountries();
        for (int i = 0; i < made._facts.Length; i++) made._facts[i] = Largest(world.Civilizations[i], made._facts[i]);
        return made;
    }

    internal IReadOnlyList<WayFact> About(Civilization realm) => _facts[realm.Id.Index];

    internal IReadOnlyList<Upheaval> UpheavalsOf(Civilization realm) => _upheavals[realm.Id.Index];

    /// <summary>When the town was left for good, if it was.</summary>
    internal (int Year, int EventId)? LeftIn(EntityId town) =>
        _left.TryGetValue(town, out (int Year, int EventId) left) && _world.Settlements[town].AbandonedYear == left.Year
            && !_world.Settlements[town].EndedWithWorld ? left : null;

    internal EntityId RulerIn(Civilization realm, int year)
    {
        EntityId found = EntityId.None;
        foreach ((int from, int to, EntityId who) in _reigns[realm.Id.Index])
        {
            if (from <= year && year <= to) found = who;
        }

        return found;
    }

    /// <summary>Whether something may be made up about this people.</summary>
    internal bool IsFree(EntityId realm) => _free || _world.Peoples?.IsWritten(realm) != true;

    private void ReadReigns()
    {
        foreach (Figure figure in _world.Figures)
        {
            foreach (OfficeHolding held in figure.Offices)
            {
                if (held.Kind != OfficeKind.Ruler) continue;
                _reigns[held.CivilizationId.Index].Add((held.FromYear, held.ToYear ?? _world.EndYear, figure.Id));
            }
        }

        foreach (var reigns in _reigns)
        {
            reigns.Sort((one, other) => one.From.CompareTo(other.From) is var order and not 0 ? order : one.Who.CompareTo(other.Who));
        }
    }

    // -----------------------------------------------------------------------
    // The chronicle
    // -----------------------------------------------------------------------

    private void Read(HistoryEvent entry)
    {
        EntityId subject = entry.Subject, obj = entry.Object, at = entry.Location;
        switch (entry.Kind)
        {
            case EventKind.CivilizationFounded:
                Civilization born = _world.Civilizations[subject];
                Add(subject, "Founded", place: at, who: born.RulerIds.Count > 0 ? born.RulerIds[0] : default);
                break;
            case EventKind.CivilizationFell: Upset(subject, "Fell"); break;
            case EventKind.CapitalMoved: Add(subject, "Moved", place: at); break;

            // The land and the weather.
            case EventKind.SettlementFamine: Loss(obj, "Famine", 40); break;
            case EventKind.PlagueBegan or EventKind.PlagueSpread: Loss(obj, "Plague", 25); break;
            case EventKind.TownBurned: Loss(at, "Fire", 0); break;
            case EventKind.WaterSickened: Loss(at, "BadWater", 0); break;
            case EventKind.WaterBrought: Add(at, "Wells", place: subject); break;
            case EventKind.DisasterStruck:
                if (Disaster(entry.DataValue("kind")) is { } blow) Loss(obj, blow, 0);
                break;
            case EventKind.MurrainBegan: Add(obj, "Murrain", place: subject); break;
            case EventKind.FisheryFailed: Add(obj, "Fishless", place: subject); break;
            case EventKind.FisheryReturned: Add(obj, "FishBack", place: subject); break;
            case EventKind.LastWoodFelled: Add(obj, "Wood"); break;
            case EventKind.FieldsWornOut: Add(obj, "Fields", place: subject); break;
            case EventKind.MineWorkedOut: Add(obj, "MineOut", place: subject); break;
            case EventKind.MiningRush: Add(obj, "Rush", place: subject); break;
            case EventKind.SettlementAbandoned:
                Add(obj, "Left", place: subject, weight: _world.Settlements[subject].PeakPopulation);
                _left[subject] = (entry.Year, entry.Id);
                break;

            // War.
            case EventKind.BattleFought when _world.Battles.Contains(subject):
                Battle battle = _world.Battles[subject];
                EntityId beaten = battle.VictorId == battle.AttackerId ? battle.DefenderId : battle.AttackerId;
                if (battle.VictorId.IsNone || beaten.IsNone) break;
                if (battle.IsSiege)
                {
                    if (battle.VictorId == battle.DefenderId) Held(battle);
                    break;
                }

                Add(battle.VictorId, "Victory", place: battle.SettlementId, foe: beaten, weight: battle.TotalLosses);
                Add(beaten, "Defeat", place: battle.SettlementId, foe: battle.VictorId, weight: battle.TotalLosses);
                break;
            case EventKind.SiegeLifted when _world.Battles.Contains(subject): Held(_world.Battles[subject]); break;
            case EventKind.SettlementSacked: Add(Loser(entry), "Sacked", place: subject, foe: obj, weight: Number(entry, "lost")); break;
            case EventKind.SettlementOccupied:
                Add(Loser(entry), "Fallen", place: subject, foe: obj);
                if (_world.Settlements[subject].IsCapital) Upset(Loser(entry), "War");
                break;
            case EventKind.SettlementRestored: Add(at, "Recovered", place: subject, foe: obj); break;
            case EventKind.WarEnded when _world.Wars.Contains(subject): Ended(_world.Wars[subject]); break;
            case EventKind.AllianceFormed: Both("Ally"); break;
            case EventKind.AllianceBroken: Both("AllyLost"); break;
            case EventKind.HomageSworn: Add(subject, "Homage", foe: obj); break;
            case EventKind.VassalFreed or EventKind.TributeRefused: Add(subject, "HomageEnd", foe: obj); break;
            case EventKind.VassalAnnexed: Add(obj, "Annexed", foe: subject); break;

            // Those who rule, and those who would like to.
            case EventKind.RegencyBegan: Ruling(obj, "Child"); break;
            case EventKind.SuccessionDisputed: Ruling(subject, "Quarrel"); break;
            case EventKind.RulerDeposed:
                Add(obj, "Deposed", who: subject);
                Upset(obj, "Throne", RulerIn(_world.Civilizations[obj], entry.Year + 1));
                break;
            case EventKind.DynastyEnded: Add(obj, "Childless"); break;
            case EventKind.DynastyAscended when obj.Kind == EntityKind.Civilization && entry.Extra is { Count: > 0 }:
                GovernmentForm form = _world.CultureOf(_world.Civilizations[obj]).Government;
                // Where rulers are elected a new house is no upheaval.
                if (form is GovernmentForm.Monarchy or GovernmentForm.Chiefdom && _world.Civilizations[obj].FoundedYear < entry.Year)
                    Upset(obj, "Throne", entry.Extra[0]);
                break;
            case EventKind.ConspiracyExposed or EventKind.ConspiracyAttempted:
                Add(RealmRuledBy(obj, entry.Year), "Plot", place: at, who: subject);
                break;
            case EventKind.FigureDied when _world.Figures[subject] is var dead && RealmRuledBy(subject, entry.Year) is { IsNone: false } ruled:
                if (dead.DeathCause is DeathCause.Assassination or DeathCause.Poisoning) Add(ruled, "Murdered", place: at, who: subject);
                else if (dead.DeathCause == DeathCause.Battle) Add(ruled, "KingFell", who: subject);
                break;
            case EventKind.EpithetEarned when obj.Kind == EntityKind.Civilization: Remembered(entry); break;
            case EventKind.RevoltBroke:
                Add(obj, "Revolt", place: subject);
                Upset(obj, "Revolt", place: subject);
                break;
            case EventKind.RevoltCrushed or EventKind.RevoltPrevailed: Add(obj, "Revolt", place: subject, weight: Number(entry, "lost")); break;
            case EventKind.RevoltSeceded:
                Add(obj, "Revolt", place: subject, weight: Number(entry, "lost"));
                Add(at, "Secession", place: subject, foe: obj);
                break;
            case EventKind.RevoltUsurped:
                Add(obj, "Usurped", place: subject, who: at);
                Upset(obj, "Throne", at);
                break;

            // Faith and letters.
            case EventKind.StateFaithChanged:
                Add(subject, "NewFaith", place: at);
                if (Named(obj)) Upset(subject, "Faith", obj);
                break;
            case EventKind.HolySiteFounded: Add(Owner(at), "Shrine", place: at); break;
            case EventKind.HeresyTried or EventKind.HeresyForbidden: Add(subject, "Heresy", place: at); break;
            case EventKind.HouseOfLettersLost: Add(Owner(at), "BooksLost", place: at, weight: Number(entry, "lost")); break;
            case EventKind.TechniqueFound: Add(at, "Craft", place: subject); break;
            case EventKind.ApparitionRecorded:
                Add(obj, "Comet", place: at, weight: entry.DataValue("grade") == "a great comet" ? 2 : 1);
                break;

            // Money and roads.
            case EventKind.DearYear: Add(subject, "Dear", what: entry.DataValue("good")); break;
            case EventKind.CoinDebased: Add(subject, "BadCoin"); break;
            case EventKind.CoinReformed: Add(subject, "GoodCoin"); break;
            case EventKind.MarketRuined: Add(at, "Ruined", place: subject); break;
            case EventKind.RoadPaved: Add(Owner(at), "Paved", place: at); break;
            case EventKind.BrigandageWorsened: Add(obj, "Robbers", place: subject); break;
            case EventKind.CompanyTurnedRobber: Add(Owner(subject), "Robbers", place: subject); break;
            case EventKind.JourneyWaylaid when _world.Figures[subject].DeathYear == entry.Year: Lost(); break;
            case EventKind.DuelFought: Add(_world.Figures[subject].CivilizationId, "Duel", place: at); break;
            case EventKind.SettlementSpecialized when _world.Settlements[subject] is
                { Specialization: not SettlementSpecialization.None, StoodToTheEnd: true } town && town.SpecializedYear == entry.Year:
                Add(obj, "Trade", place: subject, what: town.Specialization.ToString(), weight: town.Population);
                break;
        }

        void Add(EntityId realm, string name, EntityId place = default, EntityId who = default, EntityId foe = default,
            string? what = null, int weight = 0)
        {
            if (!Standing(realm, entry.Year)) return;
            _facts[realm.Index].Add(new WayFact(
                name, entry.Id, entry.Year, entry.Day, Known(place), Known(who), Known(foe), what, weight, entry.DataValue("season")));
        }

        void Upset(EntityId realm, string name, EntityId who = default, EntityId place = default)
        {
            if (realm.Kind != EntityKind.Civilization) return;
            if ((!who.IsNone && !Named(who)) || (!place.IsNone && !Named(place))) return;
            _upheavals[realm.Index].Add(new Upheaval(name, entry.Year, entry.Id, Known(who), Known(place)));
        }

        void Loss(EntityId realm, string name, int least)
        {
            int lost = Number(entry, "lost");
            if (lost >= least) Add(realm, name, place: subject, weight: lost);
        }

        void Both(string name)
        {
            Add(subject, name, foe: obj);
            Add(obj, name, foe: subject);
        }

        void Held(Battle siege)
        {
            if (!siege.SettlementId.IsNone)
                Add(siege.DefenderId, "Siege", place: siege.SettlementId, foe: siege.AttackerId, weight: siege.TotalLosses);
        }

        void Ended(War war)
        {
            if (war.Outcome is WarOutcome.AggressorVictory or WarOutcome.DefenderVictory)
            {
                bool attackers = war.Outcome == WarOutcome.AggressorVictory;
                EntityId winner = attackers ? war.AggressorId : war.DefenderId, loser = attackers ? war.DefenderId : war.AggressorId;
                Add(winner, "WarWon", foe: loser);
                Add(loser, "WarLost", foe: winner);
                Upset(loser, "War");
            }
            else if (entry.Year - war.StartYear >= 4)
            {
                Add(war.AggressorId, "LongWar", foe: war.DefenderId, weight: entry.Year - war.StartYear);
                Add(war.DefenderId, "LongWar", foe: war.AggressorId, weight: entry.Year - war.StartYear);
            }
        }

        void Ruling(EntityId ruler, string name) => Add(RealmRuledBy(ruler, entry.Year), name, who: ruler);

        void Lost()
        {
            Figure gone = _world.Figures[subject];
            string cause = entry.DataValue("cause") ?? string.Empty;
            string? name = gone.DeathCause == DeathCause.LostAtSea ? "Sea"
                : cause is "taken by armed men on the way" or "set upon on the road" or "robbed at a crossing" ? "Waylaid" : null;
            // The road ends where nobody saw them arrive, and that may be another realm's town.
            if (name is not null) Add(gone.CivilizationId, name);
        }
    }

    private void Remembered(HistoryEvent entry)
    {
        EntityId realm = entry.Object;
        EntityId who = entry.Subject;
        string? name = entry.DataValue("epithet") switch
        {
            "the Enduring" or "the Long-Reigning" => "LongReign",
            "the Peaceable" or "the Peacemaker" => "GoodPeace",
            "the Learned" or "the Wise" => "Wise",
            "the Fierce" or "the Hard" => "HardRuler",
            "the Brief" or "the Short-Lived" => "Brief",
            "the Pious" or "the Devout" => "Pious",
            "the Unlucky" or "the Luckless" or "the Ill-Starred" => "Unlucky",
            _ => null,
        };
        if (name is null || !Standing(realm, entry.Year) || !Named(who)) return;
        // Only a ruler gives a realm its laws and feasts. Anybody may have been wise.
        if (name != "Wise" && !_reigns[realm.Index].Exists(reign => reign.Who == who)) return;
        _facts[realm.Index].Add(new WayFact(name, entry.Id, entry.Year, entry.Day, EntityId.None, who, EntityId.None, null, 0));
    }

    /// <summary>What a country is, whatever happened in it.</summary>
    private void ReadCountries()
    {
        foreach (Civilization realm in _world.Civilizations)
        {
            if (!Standing(realm.Id, realm.FoundedYear) || SeatOf(realm) is not { } seat) continue;
            _facts[realm.Id.Index].Add(new WayFact(
                "Beast", -1, realm.FoundedYear, 0, seat.RegionId, EntityId.None, EntityId.None,
                Folklore.BeastOf(_world.Regions[seat.RegionId]), 0));
        }
    }

    /// <summary>Its capital, or the first town it founded once it has lost them all.</summary>
    internal Settlement? SeatOf(Civilization realm)
    {
        if (_world.Settlements.Contains(realm.CapitalId)) return _world.Settlements[realm.CapitalId];
        foreach (Settlement town in _world.Settlements)
        {
            if (town.FoundedBy == realm.Id || town.CivilizationId == realm.Id) return town;
        }

        return null;
    }

    // -----------------------------------------------------------------------
    // Small questions
    // -----------------------------------------------------------------------

    private bool Standing(EntityId realm, int year) =>
        realm.Kind == EntityKind.Civilization && _world.Civilizations.Contains(realm) && IsFree(realm)
        && _world.Civilizations[realm] is var one && one.FoundedYear <= year && (one.EndedYear is not int ended || year <= ended);

    /// <summary>Whether somebody or something may be named in what is made up here.</summary>
    private bool Named(EntityId id)
    {
        if (_free) return true;
        if (id.Kind == EntityKind.Religion)
        {
            Religion faith = _world.Religions[id];
            return faith.Canon is null && !Folklore.Written(_world, faith.OriginSettlementId);
        }

        return !Folklore.Written(_world, id);
    }

    /// <summary>The one named, or nobody when an author wrote them.</summary>
    private EntityId Known(EntityId id) => id.IsNone || !Named(id) ? EntityId.None : id;

    /// <summary>The realm a town has always been in. Where it changed hands the chronicle does not say whose it was.</summary>
    private EntityId Owner(EntityId town) =>
        town.Kind == EntityKind.Settlement && _world.Settlements[town] is var one && one.FoundedBy == one.CivilizationId
            ? one.CivilizationId
            : EntityId.None;

    private EntityId RealmRuledBy(EntityId ruler, int year)
    {
        if (ruler.Kind != EntityKind.Figure) return EntityId.None;
        foreach (OfficeHolding held in _world.Figures[ruler].Offices)
        {
            if (held.Kind == OfficeKind.Ruler && held.FromYear <= year && (held.ToYear ?? int.MaxValue) >= year) return held.CivilizationId;
        }

        return EntityId.None;
    }

    private static EntityId Loser(HistoryEvent entry)
    {
        if (entry.Extra is not null)
        {
            foreach (EntityId id in entry.Extra)
            {
                if (id.Kind == EntityKind.Civilization) return id;
            }
        }

        return EntityId.None;
    }

    private static string? Disaster(string? kind) => kind switch
    {
        "an earthquake" => "Quake",
        "an eruption" => "Eruption",
        "a great flood" => "Flood",
        "a storm off the sea" => "Storm",
        "wildfire" => "Wildfire",
        "a killing winter" => "Winter",
        _ => null,
    };

    private static int Number(HistoryEvent entry, string key) =>
        int.TryParse(entry.DataValue(key), NumberStyles.Integer, CultureInfo.InvariantCulture, out int number) ? number : 0;

    /// <summary>The largest of each kind in each age. Two hundred famines are one thing to remember.</summary>
    private static List<WayFact> Largest(Civilization realm, List<WayFact> all)
    {
        var best = new DetMap<string, WayFact>(StringComparer.Ordinal);
        foreach (WayFact fact in all)
        {
            string key = fact.Name + "/" + fact.What + "/" + ((fact.Year - realm.FoundedYear) / Period).ToString(CultureInfo.InvariantCulture);
            if (!best.TryGetValue(key, out WayFact? held) || fact.Weight > held!.Weight) best[key] = fact;
        }

        return best.Values.OrderBy(fact => fact.Year).ThenBy(fact => fact.EventId).ThenBy(fact => fact.Name, StringComparer.Ordinal).ToList();
    }
}
