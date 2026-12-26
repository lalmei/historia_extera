using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What emptied a place.</summary>
public enum RuinCause
{
    /// <summary>It shrank for years, and no one misfortune took most of its people.</summary>
    Decline = 0,
    Famine = 1,
    Plague = 2,
    Sack = 3,
    Disaster = 4,

    /// <summary>The day its author ended the world.</summary>
    Ending = 5,

    /// <summary>Nobody follows the faith it was raised for.</summary>
    FaithFaded = 6,

    /// <summary>Its great fires.</summary>
    Fire = 7,

    /// <summary>Its fields could no longer feed it.</summary>
    WornFields = 8,

    /// <summary>Its seams gave out.</summary>
    EmptyMine = 9,
}

/// <summary>Something a visitor would notice, and the event it comes from.</summary>
public enum TraceKind
{
    /// <summary>Nothing was carried away: it ended on one day.</summary>
    LeftInADay = 0,

    /// <summary>A wall pulled down in a sack and never raised again.</summary>
    WallPulledDown = 1,
    Sacked = 2,
    PlagueDead = 3,
    Hunger = 4,
    Disaster = 5,

    /// <summary>A library whose books were left on the shelves.</summary>
    Shelves = 6,

    /// <summary>A wall whose master mason is known.</summary>
    MasonsWall = 7,

    /// <summary>The place was already too large for its people.</summary>
    EmptyQuarters = 8,

    /// <summary>The last people had time to go.</summary>
    PackedUp = 9,
    Workshop = 10,
    QuietRoad = 11,
    Burned = 12,
    ThinSoil = 13,
    DeadShafts = 14,
}

/// <summary>A trace, resting on one event. <paramref name="Until"/> is the last year of a run of them.</summary>
public sealed record ExportTrace(TraceKind Kind, int EventId, int? Until);

/// <summary>A recorded thing or book that still lies there.</summary>
public sealed record ExportLeftThing(EntityId WorkId, bool Copy, int Year);

/// <summary>One place nobody lives in or keeps any more.</summary>
/// <param name="Id">The town, the holy site or the house of letters.</param>
/// <param name="Year">The year it was left.</param>
/// <param name="CauseEventIds">What the cause rests on, oldest first, ending with the event of the end itself.</param>
/// <param name="HeightYear">The year a town had the most people.</param>
/// <param name="EndPeople">How many a town still had when it was left.</param>
/// <param name="LastToLeave">Recorded people known to have left with the last of them, three at most.</param>
/// <param name="RefugeId">Where most of the last people went.</param>
/// <param name="BuiltOverBy">The town that lives on the same spot now.</param>
/// <param name="State">The state of the houses of a town, or of the building.</param>
public sealed record ExportRuin(
    EntityId Id,
    RuinCause Cause,
    int Year,
    IReadOnlyList<int> CauseEventIds,
    int? HeightYear,
    int? HeightPeople,
    int? EndPeople,
    IReadOnlyList<EntityId>? LastToLeave,
    EntityId? RefugeId,
    EntityId? BuiltOverBy,
    RemainState State,
    IReadOnlyList<ExportRemain> Remains,
    IReadOnlyList<ExportLeftThing>? LeftBehind,
    IReadOnlyList<ExportTrace> Traces);

/// <summary>What each ruin was, how it ended and what is left of it.</summary>
/// <remarks>
/// Worked out from the finished world when it is written, and nothing is drawn by lot: the same history has
/// the same ruins. What the chronicle does not say is left out.
/// </remarks>
public sealed record ExportRuins
{
    /// <summary>Share of the last fall in people that one misfortune must have taken to be called the cause.</summary>
    private const double CauseShare = 0.3;

    /// <summary>Years before the last good one in which the top of the fall is looked for.</summary>
    private const int Overlook = 30;

    /// <summary>A sack this near the end is the cause, whatever else took more people.</summary>
    private const int SackedForGood = 3;

    /// <summary>How long one plague is taken to stay in a town, at most.</summary>
    private const int PlagueStays = 4;

    private const int MostEvents = 3, MostTraces = 3, MostPeople = 3;

    /// <summary>Towns first, then holy sites, then houses of letters, each by id.</summary>
    public required IReadOnlyList<ExportRuin> Places { get; init; }

    internal static ExportRuins? Of(WorldState world)
    {
        var remains = new Remains(world);
        List<ExportLeftThing>[] left = LeftBehind(world);
        List<EntityId>[] leavers = Leavers(world, remains);
        DetMap<string, int> plagueEnds = PlagueEnds(world);
        DetMap<EntityId, SeriesLog.Series> people = People(world);
        var places = new List<ExportRuin>();
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive) places.Add(Town(world, remains, town, people, plagueEnds, left[town.Id.Index], leavers[town.Id.Index]));
        }

        var faded = new DetMap<EntityId, HistoryEvent>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind == EventKind.ReligionFaded) faded[entry.Subject] = entry;
        }

        foreach (HolySite site in world.HolySites)
        {
            // One in a town goes with the town, and people find a use for it while they live there.
            if (site.IsWithinSettlement) continue;
            HistoryEvent? end = faded.TryGetValue(site.ReligionId, out HistoryEvent? entry) ? entry : remains.Ended;
            if (end is null) continue;
            ExportRemain building = remains.OfSite(site, end.Year, 0.0);
            places.Add(Lone(site.Id, end == remains.Ended ? RuinCause.Ending : RuinCause.FaithFaded, end.Year, new[] { end.Id }, building));
        }

        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            Settlement town = world.Settlements[house.SettlementId];
            if (town.IsActive && remains.IsLost(house)) places.Add(House(remains, house, town));
        }

        return places.Count == 0 ? null : new ExportRuins { Places = places };
    }

    private static ExportRuin Lone(EntityId id, RuinCause cause, int year, IReadOnlyList<int> events, ExportRemain building) =>
        new(id, cause, year, events, null, null, null, null, null, null, building.State, new[] { building }, null, Array.Empty<ExportTrace>());

    /// <summary>A library lost in a town that lives on.</summary>
    private static ExportRuin House(Remains remains, HouseOfLetters house, Settlement town)
    {
        int year = house.EndYear!.Value;
        var events = new List<int>();
        RuinCause cause = RuinCause.Decline;
        foreach (HistoryEvent entry in remains.Told(town))
        {
            if (entry.Year != year) continue;
            if (entry.Kind == EventKind.HouseOfLettersLost && entry.Subject == house.Id)
            {
                events.Add(entry.Id);
            }
            else if (house.EndCause == TownFireSystem.GreatFire)
            {
                // Told after the loss it caused, unlike a sack or a disaster, so the loss stays with it.
                if (entry.Kind != EventKind.TownBurned) continue;
                cause = RuinCause.Fire;
                events.Add(entry.Id);
            }
            else if (house.Ending == HouseOfLettersEnd.Destroyed && entry.Kind is EventKind.SettlementSacked or EventKind.DisasterStruck)
            {
                cause = entry.Kind == EventKind.SettlementSacked ? RuinCause.Sack : RuinCause.Disaster;
                events.Clear();
                events.Add(entry.Id);
            }
        }

        return Lone(house.Id, cause, year, events, remains.OfHouse(house));
    }

    private static ExportRuin Town(
        WorldState world,
        Remains remains,
        Settlement town,
        DetMap<EntityId, SeriesLog.Series> people,
        DetMap<string, int> plagueEnds,
        List<ExportLeftThing> left,
        List<EntityId> leavers)
    {
        int year = town.AbandonedYear!.Value;
        IReadOnlyList<HistoryEvent> told = remains.Told(town);
        SeriesLog.Series? series = people.TryGetValue(town.Id, out SeriesLog.Series? found) ? found : null;
        int heightAt = 0;
        for (int i = 1; series is not null && i < series.Values.Count; i++)
        {
            if (series.Values[i] > series.Values[heightAt]) heightAt = i;
        }

        HistoryEvent? end = null;
        foreach (HistoryEvent entry in told)
        {
            if (entry.Kind == EventKind.SettlementAbandoned) end = entry;
        }

        var evidence = new List<HistoryEvent>();
        RuinCause cause = RuinCause.Ending;
        if (!town.EndedWithWorld) cause = CauseOf(told, series, year, plagueEnds, evidence);
        else if (remains.Ended is { } ended) evidence.Add(ended);
        if (end is not null) evidence.Add(end);

        List<ExportRemain> parts = remains.OfTown(town);
        return new ExportRuin(
            Id: town.Id,
            Cause: cause,
            Year: year,
            CauseEventIds: evidence.Select(entry => entry.Id).ToArray(),
            HeightYear: series is null ? null : series.FromYear + heightAt,
            HeightPeople: town.PeakPopulation,
            EndPeople: series is null ? town.Population : (int)series.Values[^1],
            LastToLeave: leavers.Count == 0 ? null : leavers,
            RefugeId: end?.DataValue("refuge") is { } name ? Refuge(world, town, name, year) : null,
            BuiltOverBy: LostThings.TownAt(world, town.Id)?.Id,
            State: Overall(parts),
            Remains: parts,
            LeftBehind: left.Count == 0 ? null : left,
            Traces: Traces(town, told, parts, left, cause, evidence));
    }

    /// <summary>
    /// The state of a town as a whole: that of its houses, but no worse than broken while something taller stands.
    /// </summary>
    /// <remarks>The same rule as <c>placeState</c> in <c>decay.ts</c>.</remarks>
    private static RemainState Overall(List<ExportRemain> parts)
    {
        RemainState state = parts[0].State;
        bool stands = parts.Exists(part => part.Kind is RemainKind.Walls or RemainKind.Keep or RemainKind.Temple or RemainKind.Letters
            && part.State <= RemainState.Broken);
        return stands && state > RemainState.Broken ? RemainState.Broken : state;
    }

    /// <summary>
    /// What took the people of a town in its last fall, from the losses the chronicle wrote down.
    /// </summary>
    /// <remarks>
    /// The engine gives up a town after years at less than half its height and calls that "years of decline".
    /// This looks at what brought it there: from the top of the last fall to the end, each yearly loss goes to
    /// the famine, the sack, the disaster or the plague of that year.
    /// </remarks>
    private static RuinCause CauseOf(
        IReadOnlyList<HistoryEvent> told, SeriesLog.Series? series, int end, DetMap<string, int> plagueEnds, List<HistoryEvent> evidence)
    {
        int from = end - Overlook;
        double fall = 0.0;
        if (series is not null)
        {
            IReadOnlyList<double> values = series.Values;
            double height = 0.0;
            for (int i = 0; i < values.Count; i++) height = Math.Max(height, values[i]);
            int good = values.Count - 1;
            while (good > 0 && values[good] < height / 2.0) good--;
            int top = good;
            for (int i = Math.Max(0, good - Overlook); i <= good; i++)
            {
                if (values[i] > values[top]) top = i;
            }

            from = series.FromYear + top;
            fall = values[top] - values[^1];
        }

        var lost = new double[(int)RuinCause.EmptyMine + 1];
        var why = new List<(HistoryEvent Entry, RuinCause Kind, double Lost)>();
        HistoryEvent? sacked = null;
        foreach (HistoryEvent entry in told)
        {
            if (entry.Year < from || entry.Year > end) continue;
            RuinCause kind = entry.Kind switch
            {
                EventKind.SettlementFamine => RuinCause.Famine,
                EventKind.SettlementSacked => RuinCause.Sack,
                EventKind.DisasterStruck => RuinCause.Disaster,
                EventKind.TownBurned => RuinCause.Fire,
                EventKind.PlagueBegan or EventKind.PlagueSpread => RuinCause.Plague,
                _ => RuinCause.Decline,
            };
            if (kind == RuinCause.Decline) continue;
            double dead = Lost(entry);

            // A plague event counts its first weeks. What the town lost while the plague was in it, and nothing else took, is the plague's.
            if (kind == RuinCause.Plague && series is not null)
            {
                int until = plagueEnds.TryGetValue(entry.DataValue("name") ?? string.Empty, out int last) && last >= entry.Year ? last : entry.Year;
                dead = Math.Max(dead, Unexplained(told, series, entry.Year, Math.Min(until, entry.Year + PlagueStays)));
            }

            if (kind == RuinCause.Sack) sacked = entry;
            lost[(int)kind] += dead;
            why.Add((entry, kind, dead));
        }

        var cause = RuinCause.Decline;
        for (int kind = 1; kind < lost.Length; kind++)
        {
            if (lost[kind] > lost[(int)cause] && lost[kind] >= fall * CauseShare) cause = (RuinCause)kind;
        }

        // The abandonment itself names the ground, when the ground is what failed.
        HistoryEvent? spent = null;
        string? named = told.LastOrDefault(entry => entry.Kind == EventKind.SettlementAbandoned)?.DataValue("cause");
        if (named is FeatureStates.EndOfMines or FeatureStates.WornOutFields)
        {
            cause = named == FeatureStates.EndOfMines ? RuinCause.EmptyMine : RuinCause.WornFields;
            EventKind sign = cause == RuinCause.EmptyMine ? EventKind.MineWorkedOut : EventKind.FieldsWornOut;
            spent = told.LastOrDefault(entry => entry.Kind == sign && entry.Year <= end);
        }

        if (sacked is not null && sacked.Year >= end - SackedForGood) cause = RuinCause.Sack;
        if (cause is RuinCause.EmptyMine or RuinCause.WornFields)
        {
            if (spent is not null) evidence.Add(spent);
            return cause;
        }

        if (cause == RuinCause.Decline)
        {
            foreach (HistoryEvent entry in told)
            {
                if (entry.Year >= from && entry.Year < end && entry.Kind is EventKind.SettlementDeclined or EventKind.TradeRouteClosed)
                {
                    evidence.Add(entry);
                }
            }

            if (evidence.Count > MostEvents) evidence.RemoveRange(0, evidence.Count - MostEvents);
            return cause;
        }

        evidence.AddRange(why.Where(one => one.Kind == cause)
            .OrderByDescending(one => one.Lost).ThenBy(one => one.Entry.Id).Take(MostEvents)
            .Select(one => one.Entry).OrderBy(entry => entry.Id));
        return cause;
    }

    /// <summary>The dead an event gives a number for.</summary>
    private static int Lost(HistoryEvent entry) =>
        int.TryParse(entry.DataValue("lost"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int n) ? n : 0;

    /// <summary>What a town lost over some years beyond the losses other events give a number for.</summary>
    private static double Unexplained(IReadOnlyList<HistoryEvent> told, SeriesLog.Series series, int from, int until)
    {
        double sum = 0.0;
        for (int year = from; year <= until; year++)
        {
            int i = year - series.FromYear;
            if (i <= 0 || i >= series.Values.Count) continue;
            sum += Math.Max(0.0, series.Values[i - 1] - series.Values[i]);
        }

        foreach (HistoryEvent entry in told)
        {
            if (entry.Year < from || entry.Year > until) continue;
            if (entry.Kind is not (EventKind.SettlementFamine or EventKind.SettlementSacked or EventKind.DisasterStruck or EventKind.TownBurned)) continue;
            sum -= Lost(entry);
        }

        return Math.Max(0.0, sum);
    }

    /// <summary>The most telling traces: what ended the place first, then what else is known of it.</summary>
    private static List<ExportTrace> Traces(
        Settlement town, IReadOnlyList<HistoryEvent> told, List<ExportRemain> parts, List<ExportLeftThing> left, RuinCause cause,
        List<HistoryEvent> evidence)
    {
        var found = new List<(int Weight, ExportTrace Trace)>();
        ExportRemain? wall = parts.Find(part => part.Kind == RemainKind.Walls && part.State != RemainState.Mound);
        HistoryEvent? raised = null, sacked = null, plague = null, hunger = null, disaster = null, burned = null, thin = null, shafts = null, shrunk = null, mason = null, road = null, craft = null, end = null;
        (int Lost, int Until) worst = default, run = default;
        HistoryEvent? began = null;
        int plagueDead = 0, disasterDead = 0;
        foreach (HistoryEvent entry in told)
        {
            switch (entry.Kind)
            {
                case EventKind.SettlementFortified: (raised, mason) = (entry, null); break;
                case EventKind.WorkRaised when entry.Object == town.Id: mason = entry; break;
                case EventKind.SettlementSacked: sacked = entry; break;
                case EventKind.PlagueBegan or EventKind.PlagueSpread when Counts(entry) && Lost(entry) >= plagueDead:
                    (plague, plagueDead) = (entry, Lost(entry));
                    break;
                case EventKind.SettlementFamine:
                    // Bad years that follow each other closely are one famine, and the worst of them is the one to tell.
                    if (began is null || entry.Year > run.Until + 3) (began, run) = (entry, default);
                    run = (run.Lost + Lost(entry), entry.Year);
                    if (run.Lost >= worst.Lost) (hunger, worst) = (began, run);
                    break;
                case EventKind.DisasterStruck when Counts(entry) && Lost(entry) >= disasterDead:
                    (disaster, disasterDead) = (entry, Lost(entry));
                    break;
                case EventKind.TownBurned: burned = entry; break;
                case EventKind.FieldsWornOut: thin = entry; break;
                case EventKind.MineWorkedOut: shafts = entry; break;
                case EventKind.SeamFound: shafts = null; break;
                case EventKind.SettlementDeclined: shrunk ??= entry; break;
                case EventKind.SettlementPromoted: shrunk = null; break;
                case EventKind.TradeRouteClosed when entry.Year < town.AbandonedYear: road = entry; break;
                case EventKind.PracticeLost when entry.Year == town.AbandonedYear: craft ??= entry; break;
                case EventKind.SettlementAbandoned: end = entry; break;
                case EventKind.HouseOfLettersLost when entry.Year == town.AbandonedYear && left.Exists(one => entry.Extra?.Contains(one.WorkId) == true):
                    Add(75, TraceKind.Shelves, entry);
                    break;
            }
        }

        bool pulledDown = sacked is not null && raised is not null && raised.Id < sacked.Id && !town.IsFortified && wall is not null;
        if (town.EndedWithWorld) Add(100, TraceKind.LeftInADay, end);
        Add(cause == RuinCause.Sack ? 95 : 65, pulledDown ? TraceKind.WallPulledDown : TraceKind.Sacked, sacked);
        Add(cause == RuinCause.Plague ? 90 : 55, TraceKind.PlagueDead, plague);
        Add(cause == RuinCause.Famine ? 90 : 45, TraceKind.Hunger, hunger, worst.Until);
        Add(cause == RuinCause.Disaster ? 90 : 50, TraceKind.Disaster, disaster);
        Add(cause == RuinCause.Fire ? 90 : 58, TraceKind.Burned, burned);
        Add(cause == RuinCause.WornFields ? 90 : 44, TraceKind.ThinSoil, thin);
        Add(cause == RuinCause.EmptyMine ? 90 : 62, TraceKind.DeadShafts, shafts);
        if (wall is not null && !pulledDown) Add(60, TraceKind.MasonsWall, mason);
        if (shrunk?.Year <= town.AbandonedYear - 10) Add(52, TraceKind.EmptyQuarters, shrunk);
        if (left.Count == 0 && end?.DataValue("refuge") is not null) Add(48, TraceKind.PackedUp, end);
        Add(42, TraceKind.Workshop, craft);
        Add(40, TraceKind.QuietRoad, road);
        return found.OrderByDescending(one => one.Weight).Take(MostTraces).Select(one => one.Trace).ToList();

        // Something that took one in fifty at the least, or nobody would see it generations later.
        bool Counts(HistoryEvent entry) => evidence.Contains(entry) || Lost(entry) * 50 >= town.PeakPopulation;

        void Add(int weight, TraceKind kind, HistoryEvent? entry, int until = 0)
        {
            if (entry is not null) found.Add((weight, new ExportTrace(kind, entry.Id, until > entry.Year ? until : null)));
        }
    }

    /// <summary>The town the abandonment names. Two may share a name, so the nearest of those that stood that year.</summary>
    private static EntityId? Refuge(WorldState world, Settlement from, string name, int year)
    {
        Settlement? best = null;
        double nearest = double.MaxValue;
        foreach (Settlement town in world.Settlements)
        {
            if (town.Id == from.Id || town.Name != name || town.FoundedYear > year || town.AbandonedYear < year) continue;
            double far = world.DistanceSquared(from.X, from.Z, town.X, town.Z);
            if (far >= nearest) continue;
            (best, nearest) = (town, far);
        }

        return best?.Id;
    }

    /// <summary>What still lies in each town: left there and never found.</summary>
    private static List<ExportLeftThing>[] LeftBehind(WorldState world)
    {
        List<ExportLeftThing>[] lie = Lists<ExportLeftThing>(world);
        foreach (Artifact work in world.Artifacts)
        {
            if (work.Fate == LossFate.LeftBehind && LostThings.Sought(work) is { } thing)
            {
                lie[thing.LiesAt.Index].Add(new ExportLeftThing(work.Id, false, thing.LostYear));
            }

            if (work.TomeContents is not { } contents) continue;
            foreach (TomeCopy copy in contents.Copies)
            {
                if (copy.LostFate != LossFate.LeftBehind) continue;
                // The book itself is there already.
                if (lie[copy.SettlementId.Index].Exists(one => one.WorkId == work.Id)) continue;
                bool found = contents.Copies.Exists(one => one.Recovered && one.SourceSettlementId == copy.SettlementId && one.Year >= copy.LostYear);
                if (!found) lie[copy.SettlementId.Index].Add(new ExportLeftThing(work.Id, true, copy.LostYear!.Value));
            }
        }

        return lie;
    }

    /// <summary>The recorded people who left each town with the last of its people, those who held an office first.</summary>
    private static List<EntityId>[] Leavers(WorldState world, Remains remains)
    {
        var gone = Lists<(int Rank, EntityId Id)>(world);
        foreach (Figure figure in world.Figures)
        {
            for (int i = 1; i < figure.Residences.Count; i++)
            {
                Residence from = figure.Residences[i - 1], to = figure.Residences[i];
                if (!world.Settlements.Contains(from.SettlementId) || to.SettlementId == from.SettlementId) continue;
                if (to.FromYear != world.Settlements[from.SettlementId].AbandonedYear) continue;
                if (to.Reason is ResidenceReason.Flight or ResidenceReason.Household) gone[from.SettlementId.Index].Add((figure.Offices.Count > 0 ? 0 : 1, figure.Id));
            }
        }

        foreach (Settlement town in world.Settlements)
        {
            if (!town.EndedWithWorld) continue;
            foreach (HistoryEvent entry in remains.Told(town))
            {
                if (entry.Kind == EventKind.FigureOutlived) gone[town.Id.Index].Add((world.Figures[entry.Subject].Offices.Count > 0 ? 0 : 1, entry.Subject));
            }
        }

        return gone.Select(some => some.OrderBy(one => one.Rank).ThenBy(one => one.Id).Take(MostPeople).Select(one => one.Id).ToList()).ToArray();
    }

    /// <summary>The last year of each plague by its name. A name used twice keeps the later one, which the caller limits.</summary>
    private static DetMap<string, int> PlagueEnds(WorldState world)
    {
        var ends = new DetMap<string, int>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind == EventKind.PlagueEnded && entry.DataValue("name") is { } name) ends[name] = entry.Year;
        }

        return ends;
    }

    private static DetMap<EntityId, SeriesLog.Series> People(WorldState world)
    {
        var people = new DetMap<EntityId, SeriesLog.Series>();
        foreach (SeriesLog.Series series in world.Series.All)
        {
            if (series.Entity.Kind == EntityKind.Settlement && series.Measure.Name == "population") people[series.Entity] = series;
        }

        return people;
    }

    private static List<T>[] Lists<T>(WorldState world)
    {
        var lists = new List<T>[world.Settlements.Count];
        for (int i = 0; i < lists.Length; i++) lists[i] = new List<T>();
        return lists;
    }
}
