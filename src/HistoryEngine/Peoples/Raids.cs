using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>A tribe went against a town.</summary>
/// <param name="Took">What it came away with, or null when it was driven off.</param>
/// <param name="TownLost">People of the town who were killed.</param>
/// <param name="TribeLost">People of the tribe who were killed.</param>
/// <param name="Walled">Whether the town had walls that day, and <paramref name="Garrison"/> whether it lived by its soldiers.</param>
/// <param name="GivenUp">Whether its people left the town for good.</param>
public sealed record EarlyRaid(
    int Year, int Tribe, EntityId Town, EntityId Realm, string? Took, int TownLost, int TribeLost, bool Walled, bool Garrison, bool GivenUp);

/// <summary>What a realm did about a tribe that raids it.</summary>
public enum EarlyReply
{
    /// <summary>It put walls around the town.</summary>
    Walls,

    /// <summary>It sent soldiers after the tribe.</summary>
    Hunt,

    /// <summary>It pays to be left alone.</summary>
    Tribute,

    Peace,
}

/// <param name="Town">The town that had been raided.</param>
/// <param name="Until">The first year a tribute or a peace no longer held.</param>
/// <param name="TribeLost">Those a hunt killed. Zero when it found nobody.</param>
public sealed record EarlyAnswer(int Year, int Tribe, EntityId Realm, EntityId Town, EarlyReply Reply, int? Until, int TribeLost);

/// <summary>
/// Tribes that raid towns for food, for animals or for revenge, and what realms do about it, with
/// <see cref="WorldFeatures.Raids"/>.
/// </summary>
/// <remarks>
/// <para><b>It writes the history</b>: people die on both sides, a robbed town feeds fewer for two years, and walls that
/// go up stay up. A raid never takes a town. Now and then a strong tribe makes the people of a small village give it up.</para>
///
/// <para>No town that a written people founded or holds is raided, unless its author allows it with
/// <see cref="WorldFeatures.FreePeoples"/>.</para>
/// </remarks>
public sealed partial class EarlyCenturies
{
    /// <summary>Years that a robbed town, and those who robbed it, feel it.</summary>
    private const int Robbed = 2;

    /// <summary>Years that a tribe wants revenge.</summary>
    private const int Grudge = 15;

    /// <summary>A village of more people than this is not given up because of raids.</summary>
    private const int SmallVillage = 400;

    /// <summary>How a tribe and a realm stand to each other.</summary>
    private sealed class Feud
    {
        /// <summary>The years of the raids that count for the realm's patience.</summary>
        public List<int> Raids { get; } = new();

        public int AngryUntil { get; set; }

        /// <summary>The first year a tribute or a peace no longer holds.</summary>
        public int QuietUntil { get; set; }

        public int Answered { get; set; } = int.MinValue / 2;

        /// <summary>The town that pays, until <see cref="QuietUntil"/>.</summary>
        public EntityId Pays { get; set; }
    }

    private readonly List<EarlyRaid> _raids = new();
    private readonly List<EarlyAnswer> _answers = new();
    private readonly SortedDictionary<(int Tribe, EntityId Realm), Feud> _feuds = new();
    private readonly Dictionary<EntityId, int> _robbed = new();
    private bool _raiding;

    /// <summary>Oldest first. Empty without <see cref="WorldFeatures.Raids"/>.</summary>
    public IReadOnlyList<EarlyRaid> Raided => _raids;

    /// <summary>Oldest first.</summary>
    public IReadOnlyList<EarlyAnswer> Answers => _answers;

    /// <summary>Whether tribes raid the towns.</summary>
    public bool HaveRaids => _raiding;

    /// <summary>How much of its people a town can feed after a raid, or while it pays a tribe.</summary>
    internal double Toll(Settlement town)
    {
        if (!_raiding) return 1.0;
        if (_robbed.TryGetValue(town.Id, out int year) && _year - year <= Robbed) return 0.88;
        foreach (Feud feud in _feuds.Values)
        {
            if (feud.Pays == town.Id && _year < feud.QuietUntil) return 0.96;
        }

        return 1.0;
    }

    /// <summary>Whether raids are why a town is given up.</summary>
    internal string? WhyFailing(Settlement town, int year) =>
        _raiding && _raids.Exists(one => one.Town == town.Id && one.Took is not null && year - one.Year <= 5) ? "raids" : null;

    private Feud Between(Tribe tribe, EntityId realm)
    {
        if (!_feuds.TryGetValue((tribe.Id, realm), out Feud? feud)) _feuds[(tribe.Id, realm)] = feud = new Feud();
        return feud;
    }

    /// <summary>A realm took the country of a group. The rest of its tribe does not forget, whatever had been sworn.</summary>
    private void Wrong(Tribe tribe, EntityId realm, int year)
    {
        if (!_raiding) return;
        Feud feud = Between(tribe, realm);
        feud.AngryUntil = year + Grudge;
        if (feud.QuietUntil > year && feud.Pays != default) tribe.FedUntil = Math.Min(tribe.FedUntil, year);
        Break(feud, tribe.Id, realm, year);
    }

    private void Break(Feud feud, int tribe, EntityId realm, int year)
    {
        if (feud.QuietUntil <= year) return;
        feud.QuietUntil = year;
        int at = _answers.FindLastIndex(one => one.Tribe == tribe && one.Realm == realm && one.Until is not null);
        _answers[at] = _answers[at] with { Until = year };
    }

    private void Raid(int year, IRng rng)
    {
        foreach (Tribe tribe in _tribes)
        {
            if (tribe.ToYear is not null) continue;

            // Every chief is of a kind: one in three leaves the towns alone unless there is a reason.
            int bold = _world.Root.Fork("first-peoples.chief", ((long)tribe.Id << 16) | (uint)tribe.Led.Count).NextInt(3);
            bool hungry = tribe.Groups.Exists(one => _countries[one.Country].People > _countries[one.Country].Room);
            bool angry = _feuds.Any(one => one.Key.Tribe == tribe.Id && one.Value.AngryUntil > year);
            if (bold == 0 && !hungry && !angry) continue;
            int chance = 60 / (hungry ? 2 : 1) / (angry ? 2 : 1) / (bold == 2 ? 2 : 1);
            if (rng.NextInt(chance) != 0) continue;

            double fighters = tribe.Groups.Sum(one => one.People) / 4.0;
            var towns = new List<Settlement>();
            foreach (Settlement town in _world.Settlements)
            {
                if (!town.IsActive || !MayDeal(town) || !_world.Civilizations.Contains(town.CivilizationId)) continue;
                if (!tribe.Groups.Exists(one => InReach(one, town)) || tribe.Groups.Exists(one => one.Tied?.Town == town.Id)) continue;
                if (_feuds.TryGetValue((tribe.Id, town.CivilizationId), out Feud? sworn) && year < sworn.QuietUntil) continue;
                if (fighters >= Defenders(town) * 0.35) towns.Add(town);
            }

            if (towns.Count == 0) continue;

            // They know where the walls are, and go where there are none.
            Settlement prey = rng.PickWeighted(towns, one => DetMath.IntPow(Math.Min(4.0, fighters / Defenders(one)), 2)
                * (_feuds.TryGetValue((tribe.Id, one.CivilizationId), out Feud? held) && held.AngryUntil > year ? 3.0 : 1.0));
            Strike(tribe, prey, fighters, angry, year, rng);
        }
    }

    /// <summary>How many a town can set against raiders, its walls and its soldiers counted.</summary>
    private static double Defenders(Settlement town) =>
        ((town.Population / 12.0) + (town.IsCapital ? 40.0 : 0.0)) * (town.IsFortified ? 3.0 : 1.0)
        * (town.Specialization == SettlementSpecialization.Military ? 2.5 : 1.0);

    private void Strike(Tribe tribe, Settlement town, double fighters, bool angry, int year, IRng rng)
    {
        double odds = fighters / Defenders(town);
        bool won = rng.Chance(Math.Clamp(odds / (odds + 0.7), 0.1, 0.9)), walled = town.IsFortified;
        bool garrison = town.Specialization == SettlementSpecialization.Military;
        int dead = (int)Math.Round(town.Population * (won ? rng.NextDouble(0.004, angry ? 0.035 : 0.02) : rng.NextDouble(0.0, 0.006)));
        int lost = Lose(tribe, (int)Math.Round(fighters * (won ? rng.NextDouble(0.0, 0.08) : rng.NextDouble(0.08, 0.28))), year);
        Add(town, -dead);

        string? took = !won ? null : tribe.Groups.Count == 0 ? "grain" : tribe.Groups[0].Life switch
        {
            WayOfLife.Herding => rng.NextInt(2) == 0 ? "cattle and sheep" : "horses and grain",
            WayOfLife.Farming => rng.NextInt(2) == 0 ? "grain and salt" : "cattle and tools",
            _ => rng.NextInt(2) == 0 ? "grain and tools" : "sheep and cloth",
        };
        if (won)
        {
            _robbed[town.Id] = year;
            tribe.FedUntil = year + Robbed;
        }

        EntityId realm = town.CivilizationId;
        DetMap<string, string> data = Chronicle.Data(("tribe", tribe.Name));
        if (took is not null) data["took"] = took;
        if (dead > 0) data["dead"] = Text(dead);
        if (!won && walled) data[Narration.VoiceDataKey] = "walls";
        _world.Chronicle.Record(
            year, won ? EventKind.TownRaided : EventKind.RaidBeatenOff, town.Id, realm, town.RegionId, data: data,
            significance: won ? Significance.Notable : Significance.Routine);

        // Rare: a strong tribe, a small open village, and somewhere else for its people to go.
        bool givenUp = won && !town.IsCapital && !walled && town.Population <= SmallVillage && odds >= 1.5
            && _world.History?.Keeps(town) != true && _world.ActiveSettlementsOf(_world.Civilizations[realm]).Count() > 1
            && rng.NextInt(25) == 0;
        if (givenUp) SettlementLifecycleSystem.Abandon(_world, town, year, "raids");
        _raids.Add(new EarlyRaid(year, tribe.Id, town.Id, realm, took, dead, lost, walled, garrison, givenUp));

        Feud feud = Between(tribe, realm);
        feud.Raids.RemoveAll(one => year - one > 25);
        feud.Raids.Add(year);
        Answer(tribe, town, feud, fighters, year, rng);
    }

    private void Answer(Tribe tribe, Settlement town, Feud feud, double fighters, int year, IRng rng)
    {
        if (year - feud.Answered < 3 || tribe.Groups.Count == 0) return;
        Civilization realm = _world.Civilizations[town.CivilizationId];
        CultureValues values = _world.ValuesFor(realm);
        int soldiers = realm.Population / 40;
        bool often = feud.Raids.Count >= 2;

        var may = new List<(EarlyReply? Reply, double Worth)> { (null, often ? 0.6 : 2.5) };
        if (town.IsActive && !town.IsFortified && town.Population >= 150) may.Add((EarlyReply.Walls, 1.0));
        if (soldiers >= fighters) may.Add((EarlyReply.Hunt, 0.5 + (2.0 * values.Aggression)));
        if (often && town.IsActive) may.Add((EarlyReply.Tribute, (1.2 * values.Mercantile) + (soldiers < fighters ? 1.5 : 0.0)));
        if (often) may.Add((EarlyReply.Peace, 1.5 * (1.0 - values.Aggression)));
        if (rng.PickWeighted(may, one => one.Worth).Reply is not { } reply) return;

        feud.Answered = year;
        int killed = 0;
        int? until = null;
        switch (reply)
        {
            case EarlyReply.Walls:
                SettlementLifecycleSystem.Fortify(_world, town, year);
                break;
            case EarlyReply.Hunt:
                killed = Hunt(tribe, realm, feud, soldiers, fighters, year, rng);
                break;
            default:
                until = feud.QuietUntil = year + (reply == EarlyReply.Peace ? rng.NextInt(25, 70) : rng.NextInt(10, 26));
                feud.Pays = reply == EarlyReply.Tribute ? town.Id : default;
                if (reply == EarlyReply.Tribute) tribe.FedUntil = until.Value;
                feud.AngryUntil = Math.Min(feud.AngryUntil, year);
                _world.Chronicle.Record(
                    year, reply == EarlyReply.Peace ? EventKind.TribePeace : EventKind.TribePaid, realm.Id, town.Id, town.RegionId,
                    data: Chronicle.Data(("tribe", tribe.Name), ("raids", Text(feud.Raids.Count))));
                break;
        }

        _answers.Add(new EarlyAnswer(year, tribe.Id, realm.Id, town.Id, reply, until, killed));
    }

    /// <summary>Soldiers go after a tribe. Returns how many of it they killed.</summary>
    private int Hunt(Tribe tribe, Civilization realm, Feud feud, int soldiers, double fighters, int year, IRng rng)
    {
        bool found = rng.Chance(0.65);
        int killed = 0;
        if (found)
        {
            int people = tribe.Groups.Sum(one => one.People);
            killed = Lose(tribe, (int)Math.Round(people * rng.NextDouble(0.06, 0.22)), year);
            if (_world.Settlements.Contains(realm.CapitalId) && _world.Settlements[realm.CapitalId] is { IsActive: true } seat)
            {
                Add(seat, -Math.Min(seat.Population / 50, (int)Math.Round(Math.Min(soldiers, fighters) * rng.NextDouble(0.03, 0.2))));
            }

            // Those who can, go further off.
            foreach (Group group in tribe.Groups.ToArray())
            {
                if (rng.NextInt(3) != 0 || Refuge(group.Country, group.People) is not (var refuge and >= 0)) continue;
                Move(group, refuge, year, rng);
                Watch(group);
            }

            feud.AngryUntil = year + Grudge;
        }

        DetMap<string, string> data = Chronicle.Data(("tribe", tribe.Name));
        if (killed > 0) data["lost"] = Text(killed);
        else data[Narration.VoiceDataKey] = "nobody";
        _world.Chronicle.Record(year, EventKind.TribeHunted, realm.Id, location: GroundOf(tribe.Node)?.Id ?? default, data: data);
        return killed;
    }

    /// <summary>Takes the dead out of a tribe, from its largest group first, and leaves each group somebody.</summary>
    private int Lose(Tribe tribe, int dead, int year)
    {
        int lost = 0;
        foreach (Group group in tribe.Groups.OrderByDescending(one => one.People).ThenBy(one => one.Id).ToArray())
        {
            int part = Math.Min(dead - lost, group.People / 4);
            if (part <= 0) continue;
            Change(group, -part);
            Blame(group, EarlyCause.Realm);
            Stay(group, year);
            lost += part;
        }

        return lost;
    }
}
