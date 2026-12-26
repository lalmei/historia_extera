using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>
/// Keeps a written history true while the engine invents around it.
/// </summary>
/// <remarks>
/// <para>Three jobs. It <b>protects</b>: a people with a history cannot lose its capital, or a town
/// the history names. It <b>applies</b> each fact in its year, before any system has acted on it. It
/// <b>forbids</b> what the author said never happened. <see cref="HistoryCheck"/> then reads the
/// finished world and says whether all of it held.</para>
///
/// <para>What the author asks for rather than knows, the schedule, is carried out by the
/// <see cref="Agenda"/> it owns, after the facts of each year.</para>
///
/// <para><b>A world with neither history nor schedule has no lock</b>, and every question the systems ask is behind
/// a null check, so none of its history can differ for this existing.</para>
///
/// <para>Where a system had already drawn a number before asking, it still draws it. A fact added in
/// the seventh century then leaves the first six exactly as they were, which is what lets an author
/// change one line and compare.</para>
/// </remarks>
public sealed class HistoryLock
{
    /// <summary>What a protected place never falls under. A seat is a place with a court in it.</summary>
    private const int LeastSeat = 120;
    private const int LeastTown = 40;

    /// <summary>What a famine or an exodus costs when its author gives no figure.</summary>
    private const double OrdinaryLoss = 0.10;

    private const int SitesPerAxis = 8;
    private const int Settlers = 120;
    private const int LeftBehind = 140;

    /// <summary>One people the lock covers, and the places it must keep.</summary>
    internal sealed class Ward
    {
        public Ward(AuthoredPeople people) => People = people;

        public AuthoredPeople People { get; }

        public AuthoredHistory History => People.History!;

        public EntityId Realm { get; set; } = EntityId.None;

        public EntityId Seat { get; set; } = EntityId.None;

        /// <summary>Every place the history put on the map and has not taken off it.</summary>
        public List<EntityId> Kept { get; } = new();

        /// <summary>The changes of ruler the history asks for, in order.</summary>
        public List<Reign> Reigns { get; } = new();

        /// <summary>Who in the simulation has been given each of the author's names.</summary>
        public DetMap<string, EntityId> Named { get; } = new(StringComparer.Ordinal);

        /// <summary>Whether the history ends on an empty throne.</summary>
        public bool Vacant { get; set; }
    }

    /// <summary>A fact on its way to a verdict.</summary>
    internal sealed class Entry
    {
        public Entry(Ward ward, AuthoredFact fact, int from, int to)
        {
            Ward = ward;
            Fact = fact;
            From = from;
            To = to;
        }

        public Ward Ward { get; }

        public AuthoredFact Fact { get; }

        public int From { get; }

        public int To { get; }

        public bool Done { get; set; }

        /// <summary>The person of the simulation a fact turned out to be about.</summary>
        public EntityId Cast { get; set; } = EntityId.None;

        /// <summary>Why it could not be done, when it could not.</summary>
        public string? Failure { get; set; }
    }

    private readonly List<Ward> _wards = new();
    private readonly List<Entry> _entries = new();
    private readonly DetMap<string, int> _prevented = new();
    private readonly int _end;

    private readonly Agenda _agenda;

    private HistoryLock(WorldState world, IReadOnlyList<AuthoredInstruction> schedule)
    {
        _end = world.EndYear;
        Casting = new Casting(this, _end);
        _agenda = new Agenda(this, world, schedule);
    }

    internal Casting Casting { get; }

    /// <summary>Whether the last year ends the world, which is then what kills whoever dies on its last day.</summary>
    internal bool WorldEnds { get; private init; }

    internal IReadOnlyList<Ward> Wards => _wards;

    internal IReadOnlyList<Entry> Entries => _entries;

    /// <summary>What would have happened without the lock, and in how many years.</summary>
    public IReadOnlyCollection<KeyValuePair<string, int>> Prevented => _prevented.ToList();

    internal bool WasAsked(EventKind kind, EntityId subject, int year) => _agenda.WasAsked(kind, subject, year);

    /// <summary>What became of the schedule, in the order the pack gives it.</summary>
    public IReadOnlyList<Scheduled> Schedule(WorldState world) => _agenda.Report(world);

    /// <summary>The lock for a pack, or null when it has neither a history nor a schedule.</summary>
    internal static HistoryLock? For(WorldState world, PeoplePack pack)
    {
        var held = new HistoryLock(world, pack.Schedule) { WorldEnds = pack.Ending is not null };
        foreach (AuthoredPeople people in pack.Peoples)
        {
            if (people.History is not { } history) continue;

            var ward = new Ward(people);
            held._wards.Add(ward);
            foreach (AuthoredFact fact in history.Facts)
            {
                held._entries.Add(new Entry(
                    ward,
                    fact,
                    fact.First is { } first ? YearOf(world.EndYear, first) : world.StartYear,
                    fact.Last is { } last ? YearOf(world.EndYear, last) : world.EndYear));
            }

            held.PlanReigns(world, ward);
        }

        return held._wards.Count == 0 && held._agenda.IsEmpty ? null : held;
    }

    private void PlanReigns(WorldState world, Ward ward)
    {
        List<Entry> rulers = _entries.FindAll(
            entry => entry.Ward == ward && entry.Fact.Kind == FactKind.Ruler);

        int appears = ward.People.Appears is { } before ? YearOf(_end, -before) : world.StartYear;
        if (appears < world.StartYear && rulers.Exists(entry => entry.Fact.Rank.HasValue))
        {
            foreach (Entry entry in rulers)
            {
                if (entry.Fact.Rank.HasValue) entry.Failure = "the run begins after the first ruler, so nobody can be counted";
            }

            return;
        }

        ward.Reigns.AddRange(Reigns.Plan(
            ward.People.Id, rulers, Math.Max(appears, world.StartYear), _end,
            world.Root.Fork("history:" + ward.People.Id + "/reigns")));
    }

    /// <summary>A date counted back from the end, as a year of the run.</summary>
    /// <remarks>
    /// Matches <see cref="AuthoredPeople.Appears"/>: a people that appears 490 years before the end
    /// and a fact dated -490 fall in the same year. 0 and -1 are both the last one.
    /// </remarks>
    internal static int YearOf(int end, int date) => Math.Min(end, end + date + 1);

    private int DateOf(int year) => year - _end - 1;

    // -----------------------------------------------------------------------
    // Protections
    // -----------------------------------------------------------------------

    /// <summary>Whether a town must stand: a seat of a written people, or a place its history names.</summary>
    public bool Keeps(Settlement settlement) =>
        WardOf(settlement.CivilizationId) is { } ward
        && (settlement.Id == ward.Seat || ward.Kept.Contains(settlement.Id));

    /// <summary>Stops a protected place from emptying. Returns whether it is one.</summary>
    internal bool Hold(Settlement settlement, bool failing)
    {
        if (!Keeps(settlement)) return false;

        int least = settlement.IsCapital ? LeastSeat : LeastTown;
        if (failing) Prevent($"{settlement.Name} abandoned");
        if (settlement.Population < least) settlement.Population = least;
        return true;
    }

    /// <summary>Whether a region may pass from one realm to another by treaty or by revolt.</summary>
    public bool MayPass(WorldState world, Region region, Civilization from, Civilization to, bool byRevolt)
    {
        int year = world.Year;
        if (byRevolt && Forbids(from.Id, Prohibition.Secession, year)) return false;
        if (!MayTake(to, region, year)) return false;

        Ward? ward = WardOf(from.Id);
        if (ward is null) return true;

        foreach (EntityId id in from.SettlementIds)
        {
            Settlement standing = world.Settlements[id];
            if (standing.IsActive && standing.RegionId == region.Id && Keeps(standing)) return false;
        }

        return true;
    }

    /// <summary>Whether a town may leave its realm on its own, to nobody.</summary>
    public bool MayBreakAway(WorldState world, Settlement settlement, Civilization from) =>
        MayPass(world, world.Regions[settlement.RegionId], from, from, byRevolt: true);

    /// <summary>Whether a realm may hold this ground at all.</summary>
    public bool MayTake(Civilization realm, Region region, int year) =>
        !region.IsCoastal || !Forbids(realm.Id, Prohibition.Coast, year);

    /// <summary>Records that something was stopped, for the author to read afterwards.</summary>
    internal void Prevent(string what) => _prevented[what] = _prevented.GetOrDefault(what, 0) + 1;

    // -----------------------------------------------------------------------
    // People
    // -----------------------------------------------------------------------

    /// <summary>Whether somebody must live through this year. Asked when they would have died.</summary>
    public bool Spares(Figure figure, int year)
    {
        if (!Casting.Spares(figure.Id, year)) return false;

        Prevent($"the death of {figure.FullName}");
        return true;
    }

    /// <summary>Whether a throne must not change hands this year, or not to this person.</summary>
    internal bool KeepsThrone(WorldState world, Civilization realm, Figure? claimant, int year)
    {
        if (!Casting.Seated(world, realm, year)
            && (claimant is null || Casting.MayReign(world, realm, claimant, year)))
        {
            return false;
        }

        Prevent($"the throne of {realm.Name} taken");
        return true;
    }

    /// <summary>Whether a sitting ruler may not marry.</summary>
    internal bool KeepsSingle(WorldState world, Figure figure, int year) =>
        Succession.HoldsAThrone(world, figure)
        && Forbids(figure.CivilizationId, Prohibition.MarriedRuler, year);

    /// <summary>Whether the last ruler of all died in the last year, and nobody follows.</summary>
    internal bool LeavesVacant(EntityId realm) => WardOf(realm)?.Vacant == true;

    // -----------------------------------------------------------------------
    // Prohibitions
    // -----------------------------------------------------------------------

    /// <summary>Whether a realm's history says this did not happen in this year.</summary>
    public bool Forbids(EntityId realm, Prohibition what, int year) =>
        Bans(realm, what, year)
        || (what is Prohibition.War or Prohibition.DeclareWar
            && WardOf(realm) is { } ward
            && EraOf(ward, DateOf(year))?.Invent == Invention.Minor);

    /// <summary>
    /// The same, by a fact alone. A quiet era keeps out what the engine makes up, and a scheduled war
    /// is not that.
    /// </summary>
    internal bool Bans(EntityId realm, Prohibition what, int year)
    {
        if (WardOf(realm) is not { } ward) return false;

        foreach (Entry entry in _entries)
        {
            if (entry.Ward != ward || entry.Fact.Kind != FactKind.Never) continue;
            if (year < entry.From || year > entry.To) continue;

            foreach (Prohibition one in entry.Fact.What)
            {
                if (one == what || (one == Prohibition.War && what == Prohibition.DeclareWar)) return true;
            }
        }

        return false;
    }

    /// <summary>Whether a fact keeps two realms from having anything to do with each other.</summary>
    public bool Apart(EntityId one, EntityId two, int year)
    {
        foreach (Entry entry in _entries)
        {
            if (entry.Fact.Kind != FactKind.Never || year < entry.From || year > entry.To) continue;
            if (entry.Ward.Realm.IsNone || one == two || !entry.Fact.What.Contains(Prohibition.Contact)) continue;
            if (entry.Ward.Realm != one && entry.Ward.Realm != two) continue;

            EntityId stranger = entry.Ward.Realm == one ? two : one;
            if (entry.Fact.With is null || RealmOf(entry.Fact.With) == stranger) return true;
        }

        return false;
    }

    /// <summary>Whether the schedule makes two realms know each other, however far apart they live.</summary>
    internal bool Acquainted(EntityId one, EntityId two, int year) => _agenda.Acquainted(one, two, year);

    /// <summary>Whether two realms may not end up on opposite sides of a war, even for an ally's sake.</summary>
    internal bool KeepsPeace(EntityId one, EntityId two, int year) =>
        _agenda.Pledged(one, two, year) || Apart(one, two, year);

    /// <summary>Whether an alliance holds this year whatever the two think of each other.</summary>
    internal bool KeepsAlliance(EntityId one, EntityId two, int year) => _agenda.Allied(one, two, year);

    /// <summary>What a war between these two would be over, when the author said.</summary>
    internal CasusBelli? Over(EntityId one, EntityId two, int year) => _agenda.Over(one, two, year);

    private static AuthoredEra? EraOf(Ward ward, int date)
    {
        // The year an era ends belongs to the next one; the last year of all belongs to the last era.
        foreach (AuthoredEra era in ward.History.Eras)
        {
            if (era.From <= date && (date < era.To || era.To >= -1)) return era;
        }

        return null;
    }

    /// <summary>Whether a war has a written peace ahead of it, and so may not end of its own accord.</summary>
    internal bool RunsOn(War war, int year)
    {
        foreach (Entry entry in _entries)
        {
            if (entry.Fact.Kind != FactKind.Peace || entry.From <= year || entry.Done) continue;
            if (!IsBetween(war, entry)) continue;

            foreach (Entry begun in _entries)
            {
                if (begun.Fact.Kind == FactKind.War && begun.From == war.StartYear && begun.Done
                    && IsBetween(war, begun))
                {
                    return true;
                }
            }
        }

        return false;
    }

    /// <summary>What the written fortune of a place does to the number of people it can feed.</summary>
    internal double Prosperity(Settlement settlement, int year)
    {
        // The export asks once more after the last year, for the state it ended in.
        year = Math.Min(year, _end);

        double factor = 1.0;
        if (WardOf(settlement.CivilizationId) is not { } ward) return factor;

        foreach (Entry entry in _entries)
        {
            if (entry.Ward != ward || entry.Fact.Kind != FactKind.Prosperity) continue;
            if (year < entry.From || year > entry.To) continue;
            if (entry.Fact.Name is { } name && name != settlement.Name) continue;

            factor *= entry.Fact.Factor!.Value;
        }

        return factor;
    }

    // -----------------------------------------------------------------------
    // Facts
    // -----------------------------------------------------------------------

    /// <summary>Applies everything dated this year, in the order the pack gives it.</summary>
    internal void Open(WorldState world, int year)
    {
        foreach (Ward ward in _wards) Meet(world, ward);
        Casting.Open(world, year);

        foreach (Entry entry in _entries)
        {
            if (year < entry.From || year > entry.To) continue;

            AuthoredFact fact = entry.Fact;
            Settlement? place = Place(world, entry.Ward, fact.Name);

            switch (fact.Kind)
            {
                case FactKind.TownFounded: Found(world, entry, year); break;
                case FactKind.TownLost: Lose(world, entry, year); break;
                case FactKind.Famine: Starve(world, entry, year); break;
                case FactKind.Exodus: Leave(world, entry); break;
                case FactKind.Plague: Sicken(world, entry, year); break;
                case FactKind.War: MakeWar(world, entry, year); break;
                case FactKind.Peace: MakePeace(world, entry, year); break;
                case FactKind.Adoption:
                    if (Realm(world, entry) is { } realm) Casting.Adopt(world, realm, entry, year);
                    break;
                case FactKind.Ruler or FactKind.Figure: break;
                default: entry.Done = true; break;
            }

            // A town is looked for on both sides of the fact: one was only just founded, and
            // another is only just gone.
            if (year == entry.From && !string.IsNullOrWhiteSpace(fact.Text))
            {
                Tell(world, entry, place ?? Place(world, entry.Ward, fact.Name), year);
            }
        }

        Casting.Bury(world, year);

        // Before the schedule, which reads what the two think of each other and whether they fight.
        Separate(world, year);
        _agenda.Open(world, year);

        // After the facts, so a peace the author wrote for this very year is the one that is signed.
        foreach (Ward ward in _wards)
        {
            if (Bans(ward.Realm, Prohibition.War, year)) EndWars(world, ward.Realm, year, IsFact);
            else if (Forbids(ward.Realm, Prohibition.War, year)) EndWars(world, ward.Realm, year, IsWritten);
        }
    }

    /// <summary>Ends whatever two realms had together once a fact says they had nothing.</summary>
    private void Separate(WorldState world, int year)
    {
        foreach (Entry entry in _entries)
        {
            if (entry.Fact.Kind != FactKind.Never || year < entry.From || year > entry.To) continue;
            if (entry.Ward.Realm.IsNone || !entry.Fact.What.Contains(Prohibition.Contact)) continue;

            Civilization realm = world.Civilizations[entry.Ward.Realm];
            foreach (Civilization other in world.ActiveCivilizations().ToList())
            {
                if (!Apart(realm.Id, other.Id, year)) continue;

                BreakAlliance(world, realm, other, year);
                if (Diplomacy.WarBetween(world, realm.Id, other.Id) is { } war && !IsFact(war)) Settle(world, war, year);
            }
        }
    }

    internal static void BreakAlliance(WorldState world, Civilization one, Civilization two, int year)
    {
        if (!Diplomacy.AreAllied(one, two)) return;

        one.Allies.Remove(two.Id);
        two.Allies.Remove(one.Id);
        world.Chronicle.Record(year, EventKind.AllianceBroken, one.Id, obj: two.Id);
    }

    /// <summary>Takes a people under protection in the year it is founded.</summary>
    private static void Meet(WorldState world, Ward ward)
    {
        if (!ward.Realm.IsNone) return;

        EntityId realm = world.Peoples!.RealmOf(ward.People.Id);
        if (realm.IsNone) return;

        ward.Realm = realm;
        ward.Seat = world.Civilizations[realm].CapitalId;
        ward.Kept.Add(ward.Seat);
    }

    private static void Tell(WorldState world, Entry entry, Settlement? place, int year)
    {
        AuthoredFact fact = entry.Fact;
        world.Chronicle.Record(
            year,
            EventKind.HistoryWritten,
            entry.Ward.Realm,
            location: place?.Id ?? EntityId.None,
            extra: entry.Cast.IsNone ? null : new[] { entry.Cast },
            data: Chronicle.Data(
                ("text", fact.Text!),
                ("people", entry.Ward.People.Name),
                ("fact", fact.Id)));
    }

    private void Found(WorldState world, Entry entry, int year)
    {
        // The first town of a people is founded with it. Written down as well, it is the same town.
        if (Place(world, entry.Ward, entry.Fact.Name) is not null)
        {
            entry.Done = true;
            return;
        }

        if (Realm(world, entry) is not { } realm) return;

        // Ground that turns out to be under water is struck off and the choice made again.
        Region? ground;
        SiteChoice? found = null;
        while ((ground = Ground(world, realm, entry.Fact, year)) is not null)
        {
            found = SiteSelection.Best(world, ground, SitesPerAxis);
            if (found is not null) break;
            ground.FoundUnderWater(world.Terrain);
        }

        if (ground is null || found is not { } site)
        {
            entry.Failure = "there was no ground left for it";
            return;
        }

        if (ground.Owner.IsNone)
        {
            ground.Owner = realm.Id;
            realm.TerritoryRegionIds.Add(ground.Id);
            world.Chronicle.Record(
                year, EventKind.RegionClaimed, ground.Id, obj: realm.Id, significance: Significance.Routine);
        }

        Settlement? parent = null;
        foreach (Settlement candidate in world.ActiveSettlementsOf(realm))
        {
            if (parent is null || candidate.Population > parent.Population) parent = candidate;
        }

        if (parent is not null && parent.Population - Settlers >= LeftBehind) parent.Population -= Settlers;

        IRng rng = Stream(world, entry, year);
        Settlement town = WorldBuilder.FoundSettlement(
            world, realm, world.CultureOf(realm), ground,
            site, year, Settlers, rng, parent,
            name: entry.Fact.Name);
        entry.Ward.Kept.Add(town.Id);
        entry.Done = true;
    }

    /// <summary>Where a written town goes: where its author put it, else the best the realm can reach.</summary>
    private Region? Ground(WorldState world, Civilization realm, AuthoredFact fact, int year)
    {
        Region? best = null;
        double bestScore = double.NegativeInfinity;

        foreach (Region region in world.Regions)
        {
            bool own = region.Owner == realm.Id;
            if (!region.IsLand || region.Habitability <= 0.0 || !(own || world.IsOpen(region))) continue;
            if (!MayTake(realm, region, year)) continue;

            double score;
            if (fact.X is { } x && fact.Z is { } z)
            {
                score = region.Bounds.Contains(x, z)
                    ? double.MaxValue
                    : -world.DistanceSquared(region.CenterX, region.CenterZ, x, z);
            }
            else
            {
                if (!own && !Borders(world, realm, region)) continue;

                // Good country, its own climate first, and somewhere nobody lives yet.
                score = region.Habitability;
                if (world.CultureOf(realm).Suits(region)) score += 1.0;
                if (own && Lived(world, realm, region)) score -= 2.0;
            }

            // Regions are walked in id order, so the first of equals wins every time.
            if (score > bestScore)
            {
                bestScore = score;
                best = region;
            }
        }

        return best;
    }

    private static bool Borders(WorldState world, Civilization realm, Region region)
    {
        foreach (EntityId next in region.AdjacentRegions)
        {
            if (world.Regions[next].Owner == realm.Id) return true;
        }

        return false;
    }

    private static bool Lived(WorldState world, Civilization realm, Region region)
    {
        foreach (Settlement standing in world.ActiveSettlementsOf(realm))
        {
            if (standing.RegionId == region.Id) return true;
        }

        return false;
    }

    private static void Lose(WorldState world, Entry entry, int year)
    {
        if (Place(world, entry.Ward, entry.Fact.Name) is not { } town)
        {
            entry.Failure = "the town was not there to be lost";
            return;
        }

        entry.Ward.Kept.Remove(town.Id);
        SettlementLifecycleSystem.Abandon(world, town, year, "hardship");
        entry.Done = true;

        // The seat went with it. The largest place left takes over, and is protected in its turn.
        if (town.Id != entry.Ward.Seat) return;

        Civilization realm = world.Civilizations[entry.Ward.Realm];
        SuccessionSystem.EnsureCapital(world, realm, year);
        if (realm.CapitalId == town.Id)
        {
            entry.Failure = "it was the only place the people had";
            entry.Ward.Seat = EntityId.None;
            return;
        }

        entry.Ward.Seat = realm.CapitalId;
        entry.Ward.Kept.Add(realm.CapitalId);
    }

    private static void Starve(WorldState world, Entry entry, int year)
    {
        foreach (Settlement settlement in Touched(world, entry))
        {
            int before = settlement.Population;
            int lost = Take(world, entry, settlement);
            if (lost <= 0) continue;

            entry.Done = true;
            Realms.Suffered(world, settlement, lost);

            // Said once, and not of a hamlet: the engine keeps the same silence about its own.
            if (year != entry.From || settlement.Tier < SettlementTier.Village) continue;

            world.Chronicle.Record(
                year,
                EventKind.SettlementFamine,
                settlement.Id,
                obj: settlement.CivilizationId,
                location: settlement.RegionId,
                data: Chronicle.Data(
                    ("severity", HarvestModel.SeverityLabel(0.15)),
                    ("lost", lost.ToString(CultureInfo.InvariantCulture))));

            Hardships.Record(
                world, settlement, HardshipKind.Famine, lost / (double)before, year, EventKind.SettlementFamine);
        }

        if (!entry.Done && year == entry.To) entry.Failure = "there was nobody left to suffer it";
    }

    private static void Leave(WorldState world, Entry entry)
    {
        foreach (Settlement settlement in Touched(world, entry))
        {
            if (Take(world, entry, settlement) > 0) entry.Done = true;
        }

        if (!entry.Done && world.Year == entry.To) entry.Failure = "there was nobody left to go";
    }

    private static List<Settlement> Touched(WorldState world, Entry entry)
    {
        var touched = new List<Settlement>();
        if (Realm(world, entry) is not { } realm) return touched;

        foreach (Settlement settlement in world.ActiveSettlementsOf(realm))
        {
            if (entry.Fact.Name is null || entry.Fact.Name == settlement.Name) touched.Add(settlement);
        }

        return touched;
    }

    /// <summary>One year's part of a loss the author gave for the whole length of the thing.</summary>
    private static int Take(WorldState world, Entry entry, Settlement settlement)
    {
        double share = (entry.Fact.Loss ?? OrdinaryLoss) / (entry.To - entry.From + 1);
        int lost = Math.Min(settlement.Population, (int)Math.Ceiling(settlement.Population * share));

        settlement.Population -= lost;
        Civilization realm = world.Civilizations[settlement.CivilizationId];
        realm.Population = Math.Max(0, realm.Population - lost);
        return lost;
    }

    private static void Sicken(WorldState world, Entry entry, int year)
    {
        if (Realm(world, entry) is not { } realm) return;

        Settlement? origin = null;
        foreach (Settlement candidate in world.ActiveSettlementsOf(realm))
        {
            if (origin is null || candidate.Population > origin.Population) origin = candidate;
        }

        if (origin is null)
        {
            entry.Failure = "there was nobody left to catch it";
            return;
        }

        PlagueSystem.Ignite(world, origin, entry.Fact.Name, year, Stream(world, entry, year));
        entry.Done = true;
    }

    private void MakeWar(WorldState world, Entry entry, int year)
    {
        if (Realm(world, entry) is not { } realm) return;
        if (Other(world, entry) is not { } enemy) return;

        foreach (War war in world.ActiveWars())
        {
            if (!IsBetween(war, entry)) continue;
            entry.Done = true;
            return;
        }

        // One war at a time is the engine's rule, and the author's comes first.
        EndWars(world, realm.Id, year, IsFact);
        EndWars(world, enemy.Id, year, IsFact);
        foreach (War war in world.ActiveWars())
        {
            if (!war.Involves(realm.Id) && !war.Involves(enemy.Id)) continue;
            entry.Failure = $"one side was still fighting another written war, {war.Name}";
            return;
        }

        List<Region> front = Diplomacy.Frontline(world, realm, enemy);
        if (front.Count == 0)
        {
            entry.Failure = "the other side held no land";
            return;
        }

        BreakAlliance(world, realm, enemy, year);
        Warfare.Declare(
            world, realm, enemy, entry.Fact.Over ?? CasusBelli.BorderDispute,
            EntityId.None, EntityId.None, EntityId.None, front, year);
        entry.Done = true;
    }

    private void MakePeace(WorldState world, Entry entry, int year)
    {
        foreach (War war in world.ActiveWars().ToList())
        {
            if (!IsBetween(war, entry)) continue;
            Settle(world, war, year);
            entry.Done = true;
        }

        if (!entry.Done) entry.Failure = "the war it should end was already over";
    }

    /// <summary>Brings to terms every war of a realm but the ones to be kept.</summary>
    internal void EndWars(WorldState world, EntityId realm, int year, Func<War, bool> kept)
    {
        if (realm.IsNone) return;

        foreach (War war in world.ActiveWars().ToList())
        {
            if (!war.Involves(realm) || kept(war)) continue;
            Settle(world, war, year);
        }
    }

    internal static void Settle(WorldState world, War war, int year)
    {
        if (Warfare.ActiveSiege(world, war) is { } siege)
        {
            Warfare.LiftSiege(world, siege, world.Now, "peace overtook the investment");
        }

        Warfare.MakePeace(world, war, year, world.Root.Fork("written-peace", war.Id.ToDiscriminator()));
    }

    /// <summary>Whether a war is the author's, as a fact or as an instruction.</summary>
    internal bool IsWritten(War war) => IsFact(war) || _agenda.Began(war);

    /// <summary>Whether a war is one the histories tell of.</summary>
    internal bool IsFact(War war)
    {
        foreach (Entry entry in _entries)
        {
            if (entry.Fact.Kind == FactKind.War && entry.From == war.StartYear && IsBetween(war, entry)) return true;
        }

        return false;
    }

    internal bool IsBetween(War war, Entry entry)
    {
        return IsPair(war, entry.Ward.Realm, RealmOf(entry.Fact.With!));
    }

    internal static bool IsPair(War war, EntityId one, EntityId two) =>
        (war.AggressorId == one && war.DefenderId == two) || (war.AggressorId == two && war.DefenderId == one);

    /// <summary>The realm of any people of the pack, with a history or without, or none yet.</summary>
    internal EntityId RealmOf(string people) => _realmOf?.Invoke(people) ?? EntityId.None;

    private Func<string, EntityId>? _realmOf;

    /// <summary>Tells the lock where to find peoples it does not cover, who can still be fought.</summary>
    internal void Know(AuthoredFounding founding) => _realmOf = founding.RealmOf;

    private static Civilization? Realm(WorldState world, Entry entry)
    {
        if (!entry.Ward.Realm.IsNone && world.Civilizations[entry.Ward.Realm].IsActive)
        {
            return world.Civilizations[entry.Ward.Realm];
        }

        entry.Failure = "the people had no realm";
        return null;
    }

    private static Civilization? Other(WorldState world, Entry entry)
    {
        EntityId id = world.Peoples!.RealmOf(entry.Fact.With!);
        if (!id.IsNone && world.Civilizations[id].IsActive) return world.Civilizations[id];

        entry.Failure = $"'{entry.Fact.With}' had no realm to fight";
        return null;
    }

    /// <summary>The protected place of this name, if it stands.</summary>
    private static Settlement? Place(WorldState world, Ward ward, string? name)
    {
        if (name is null) return null;

        foreach (EntityId id in ward.Kept)
        {
            if (world.Settlements[id].Name == name && world.Settlements[id].IsActive) return world.Settlements[id];
        }

        return null;
    }

    internal Ward? WardOf(EntityId realm)
    {
        if (realm.IsNone) return null;

        foreach (Ward ward in _wards)
        {
            if (ward.Realm == realm) return ward;
        }

        return null;
    }

    internal static IRng Stream(WorldState world, Entry entry, int year) =>
        world.Root.Fork("history:" + entry.Ward.People.Id + "/" + entry.Fact.Id, year);
}
