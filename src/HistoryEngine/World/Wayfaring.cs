using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Naming;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>What carries a traveller over a road. Explicit values: part of the export.</summary>
public enum RoadBy
{
    Land = 0,

    /// <summary>By boat on a river.</summary>
    River = 1,
    Sea = 2,
}

public enum RoadSurface
{
    Path = 0,
    Track = 1,
    Paved = 2,
}

/// <summary>Why a way is closed in winter.</summary>
public enum WinterBar
{
    /// <summary>Nothing on wheels gets through.</summary>
    Snow = 0,

    /// <summary>No ship leaves.</summary>
    Ice = 1,
}

/// <summary>What a traveller meets.</summary>
public enum MetKind
{
    /// <summary>From one realm into another.</summary>
    Border = 0,

    /// <summary>Country that no realm holds.</summary>
    Empty = 1,
    River = 2,

    /// <summary>A river, on a paved road.</summary>
    Bridge = 3,
    Pass = 4,
    Marsh = 5,
    Desert = 6,
    Ice = 7,

    /// <summary>A town nobody lives in, within sight of the way.</summary>
    Ruin = 8,
}

/// <summary>A place to spend the night between two towns.</summary>
public enum HaltKind
{
    Inn = 0,
    Ford = 1,
    Spring = 2,
    Well = 3,
    Hut = 4,
    Barn = 5,
    Cairn = 6,
    Tree = 7,
    Jetty = 8,
}

/// <param name="At">Days from the first town of the route, at the pace of <see cref="RoadLeg.Days"/>.</param>
/// <param name="Days">How long it lasts, for a kind of country.</param>
/// <param name="Id">The realm entered, the region, or the town that was left.</param>
/// <param name="From">The realm left, at a border.</param>
public sealed record RoadMeeting(int At, MetKind Kind, int? Days, EntityId? Id, EntityId? From);

/// <param name="Name">In the language of whoever holds the ground, or null where it has no name or an author wrote them.</param>
public sealed record RoadHalt(int At, HaltKind Kind, string? Name);

/// <summary>The way of one trade route in the last year, from its first town to its second.</summary>
/// <param name="Days">What the engine charges its own travellers, one way.</param>
/// <param name="Winter">The same in winter, in percent.</param>
/// <param name="Crossing">Whether it leaves sight of land.</param>
/// <param name="Beast">What to fear in the country on the way. It lives there.</param>
/// <param name="Waylaid">Journeys along this road alone, in the last fifty years, that somebody or something ended.</param>
/// <param name="WaylaidEvent">The last of them.</param>
public sealed record RoadLeg(
    EntityId Id, int Days, double Length, RoadBy By, RoadSurface? Surface, bool? Crossing, int Winter, WinterBar? Bar,
    IReadOnlyList<RoadMeeting> Met, IReadOnlyList<RoadHalt> Halts, string? Beast, int? Waylaid, int? WaylaidEvent);

/// <param name="Host">Whose name it goes by.</param>
/// <param name="Sign">What it is called, a key of the viewer's language files.</param>
/// <param name="Note">A line about it.</param>
public sealed record Inn(string Host, string Sign, string Note);

/// <summary>What waits for a traveller in one town.</summary>
/// <param name="Brigands">What the chronicle last said of robbers around it, when they are still there.</param>
/// <param name="Plague">When a plague reached it that is not over.</param>
/// <param name="LordId">The governor at its gate.</param>
public sealed record RoadTown(EntityId Id, IReadOnlyList<Inn> Inns, int? Brigands, int? Plague, EntityId? LordId);

/// <summary>
/// The roads as a traveller finds them in the last year: days, seasons, what is met, where to sleep, what to fear.
/// </summary>
/// <remarks>
/// <para>The days of a leg are those of <see cref="RouteGraph"/>, so a journey worked out from this file takes what
/// the engine's own travellers took. Everything else about the ground comes from the line of the road where one was
/// built, and from <see cref="Wayfinder"/> where none was.</para>
///
/// <para>Inns, their names and those of halting places are made up, and so are absent for a people an author wrote
/// unless <see cref="WorldFeatures.FreePeoples"/> is on.</para>
/// </remarks>
internal static class Wayfaring
{
    private const int Remembered = 50;

    /// <summary>Days between two halting places worth a name.</summary>
    private const int HaltEvery = 6;

    private const int MostHalts = 3;

    /// <summary>Banditry from which a road is called unsafe. The chronicle speaks of it a little above.</summary>
    private const double Unsafe = 0.25;

    internal static readonly string[] Signs =
    {
        "Lamp", "Kettle", "Bench", "Door", "Well", "Stair", "Cellar", "Stable", "Chimney", "Bell", "Table", "Boot", "Barrel", "Hook",
        "Blanket", "Oven", "Ladder", "Shutter", "Spoon", "Candle",
    };

    internal static readonly string[] SeaSigns = { "Anchor", "Oar", "Net", "Rope" };

    internal static readonly string[] Notes =
    {
        "TwoBeds", "Stew", "Dog", "Widow", "Straw", "Cards", "Early", "Songs", "Boots", "Ledger", "Goose", "Stairs", "Silent", "Mule",
        "Water", "Sheets", "Roof", "Cat", "Window", "Letters", "Honest", "Smoke", "Salt", "Cousin",
    };

    internal static (List<RoadLeg> Roads, List<RoadTown> Towns) Of(WorldState world)
    {
        Wildlife wild = Wildlife.Of(world);
        var waylaid = Waylaid(world);
        var roads = new List<RoadLeg>();
        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var taken = new DetMap<string, bool>(StringComparer.Ordinal);
        foreach (Settlement town in world.Settlements) taken[town.Name] = true;
        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (!route.StoodToTheEnd) continue;
            Settlement a = world.Settlements[route.SettlementAId], b = world.Settlements[route.SettlementBId];
            if (a.StoodToTheEnd && b.StoodToTheEnd) roads.Add(LegOf(world, wild, route, a, b, waylaid, taken));
        }

        return (roads, Towns(world, used));
    }

    // -----------------------------------------------------------------------
    // One leg
    // -----------------------------------------------------------------------

    private static RoadLeg LegOf(
        WorldState world, Wildlife wild, TradeRoute route, Settlement a, Settlement b, DetMap<EntityId, (int Count, int EventId)> waylaid,
        DetMap<string, bool> taken)
    {
        (double length, TradeRouteMode mode, RoadGrade? grade) = RouteGraph.Leg(world, route, a, b, world.EndYear);
        int days = TravelPace.OneWayDays(length, world.Config.UnitsPerTravelDay, mode, grade);
        (int? count, int? last) = waylaid.TryGetValue(route.Id, out var lost) ? (lost.Count, lost.EventId) : ((int?)null, (int?)null);
        if (mode == TradeRouteMode.Coastal)
        {
            double cold = Math.Min(WinterIn(world, world.Regions[a.RegionId]), WinterIn(world, world.Regions[b.RegionId]));
            return new RoadLeg(
                route.Id, days, length, RoadBy.Sea, null, route.WayAt(world.EndYear)?.Kind == RouteWayKind.HighSea ? true : null,
                cold < 4.0 ? 160 : cold < 10.0 ? 135 : 110, cold < -8.0 ? WinterBar.Ice : null,
                Array.Empty<RoadMeeting>(), Array.Empty<RoadHalt>(), null, count, last);
        }

        List<(int X, int Z)> line = LineOf(world, route, a, b);
        var regions = line.Select(at => RegionAt(world, at.X, at.Z)).ToList();
        (int winter, bool snow) = WinterOver(world, line, regions);
        return new RoadLeg(
            route.Id, days, length, mode == TradeRouteMode.River ? RoadBy.River : RoadBy.Land,
            grade switch { RoadGrade.Paved => RoadSurface.Paved, RoadGrade.Track => RoadSurface.Track, _ => RoadSurface.Path }, null,
            winter, snow ? WinterBar.Snow : null, Met(world, line, regions, days, grade == RoadGrade.Paved, a, b),
            Halts(world, route, line, regions, days, mode, grade, taken), BeastOf(world, wild, route, regions), count, last);
    }

    /// <summary>Points close together from one town to the other.</summary>
    private static List<(int X, int Z)> LineOf(WorldState world, TradeRoute route, Settlement a, Settlement b)
    {
        GroundGrid grid = world.Roadbed.Grid;
        TerrainBounds bounds = world.Terrain.Bounds;
        var line = new List<(int X, int Z)>();
        if (route.Road is null && world.Wayfinder.ByLand(a, b, route.Mode) is { } cells)
        {
            foreach (int cell in cells) line.Add((bounds.MinX + (cell % grid.Width * grid.Stride), bounds.MinZ + (cell / grid.Width * grid.Stride)));
            if (line.Count > 1) return line;
            line.Clear();
        }

        IReadOnlyList<RoadPoint> points = route.Road?.Points ?? new[] { new RoadPoint(a.X, a.Z), new RoadPoint(b.X, b.Z) };
        for (int i = 1; i < points.Count; i++)
        {
            int dx = points[i].X - points[i - 1].X, dz = points[i].Z - points[i - 1].Z;
            if (world.Config.EastWestPeriodic && Math.Abs(dx) > bounds.Width / 2) dx -= Math.Sign(dx) * bounds.Width;
            int steps = Math.Max(1, Math.Max(Math.Abs(dx), Math.Abs(dz)) / grid.Stride);
            for (int k = 0; k < steps; k++) line.Add((points[i - 1].X + (dx * k / steps), points[i - 1].Z + (dz * k / steps)));
        }

        line.Add((b.X, b.Z));
        return line;
    }

    private static Region RegionAt(WorldState world, int x, int z)
    {
        TerrainBounds bounds = world.Terrain.Bounds;
        int size = world.Config.RegionSize, columns = (bounds.Width + size - 1) / size, rows = (bounds.Height + size - 1) / size;
        int column = (x - bounds.MinX) / size, row = Math.Clamp((z - bounds.MinZ) / size, 0, rows - 1);
        column = world.Config.EastWestPeriodic ? ((column % columns) + columns) % columns : Math.Clamp(column, 0, columns - 1);
        return world.Regions[(row * columns) + column];
    }

    private static IReadOnlyList<RoadMeeting> Met(
        WorldState world, List<(int X, int Z)> line, List<Region> regions, int days, bool paved, Settlement a, Settlement b)
    {
        Roadbed bed = world.Roadbed;
        int last = line.Count - 1;
        var met = new List<RoadMeeting>();
        int rivers = 0, passes = 0;
        bool wasRiver = true, wasPass = false;
        GroundGrid grid = bed.Grid;
        int was = grid.IndexOfWorld(line[Math.Min(1, last)].X, line[Math.Min(1, last)].Z);
        for (int i = 2; i < last - 1; i++)
        {
            int cell = grid.IndexOfWorld(line[i].X, line[i].Z);

            // A river that runs from corner to corner is crossed between two of its cells.
            bool river = bed.IsRiver(cell)
                || (bed.IsRiver((was / grid.Width * grid.Width) + (cell % grid.Width)) && bed.IsRiver((cell / grid.Width * grid.Width) + (was % grid.Width)));
            was = cell;
            bool pass = bed.IsPass(cell);
            if (river && !wasRiver && ++rivers <= 3) Add(i, paved ? MetKind.Bridge : MetKind.River, regions[i].Id);
            if (pass && !wasPass && ++passes <= 2) Add(i, MetKind.Pass, regions[i].Id);
            (wasRiver, wasPass) = (river, pass);
        }

        // Stretches of one kind of country, and who holds it.
        EntityId realm = a.CivilizationId;
        for (int i = 0; i <= last; i++)
        {
            Region region = regions[i];
            EntityId owner = i == last ? b.CivilizationId : region.Owner;
            if (!owner.IsNone && owner != realm)
            {
                met.Add(new RoadMeeting(DayOf(i), MetKind.Border, null, owner, realm));
                realm = owner;
            }

            Stretch(i, one => one.Owner.IsNone, MetKind.Empty);
            Stretch(i, one => one.Biome == Biome.Wetland, MetKind.Marsh);
            Stretch(i, one => one.Biome == Biome.Desert, MetKind.Desert);
            Stretch(i, one => one.Biome == Biome.Glacier, MetKind.Ice);
        }

        int near = grid.Stride * 2, ruins = 0;
        foreach (Settlement town in world.Settlements)
        {
            if (town.StoodToTheEnd || ruins >= 2 || LostThings.TownAt(world, town.Id) is not null) continue;
            int at = line.FindIndex(point => world.DistanceSquared(point.X, point.Z, town.X, town.Z) <= near * near);
            if (at < 0) continue;
            Add(at, MetKind.Ruin, town.Id);
            ruins++;
        }

        return met.OrderBy(one => one.At).ThenBy(one => one.Kind).ToList();

        int DayOf(int i) => Math.Clamp((int)Math.Round(i * (double)days / last), 0, days);

        void Add(int i, MetKind kind, EntityId id) => met.Add(new RoadMeeting(DayOf(i), kind, null, id, null));

        void Stretch(int i, Predicate<Region> of, MetKind kind)
        {
            if (!of(regions[i]) || (i > 0 && of(regions[i - 1]))) return;
            int end = i;
            while (end < last && of(regions[end + 1])) end++;
            int lasts = (int)Math.Round((end - i) * (double)days / last);
            if (lasts >= 1) met.Add(new RoadMeeting(DayOf(i), kind, lasts, regions[i].Id, null));
        }
    }

    private static double WinterIn(WorldState world, Region region)
    {
        int size = world.Config.WorldSize;
        return Math.Min(Seasons.Warmth(region, 0, 4, size, world.Config.Latitudes), Seasons.Warmth(region, 2, 4, size, world.Config.Latitudes));
    }

    /// <summary>The days in winter in percent of the usual, and whether snow shuts the way to wheels.</summary>
    private static (int Percent, bool Snow) WinterOver(WorldState world, List<(int X, int Z)> line, List<Region> regions)
    {
        Roadbed bed = world.Roadbed;
        int sum = 0;
        bool snow = false;
        for (int i = 0; i < line.Count; i++)
        {
            double warm = WinterIn(world, regions[i]);
            sum += warm switch { < -12.0 => 220, < -4.0 => 180, < 2.0 => 145, < 9.0 => 120, _ => 100 };
            snow |= warm < -12.0 || (warm < -2.0 && bed.IsPass(bed.Grid.IndexOfWorld(line[i].X, line[i].Z)));
        }

        return ((int)Math.Round(sum / (double)line.Count / 5.0) * 5, snow);
    }

    private static IReadOnlyList<RoadHalt> Halts(
        WorldState world, TradeRoute route, List<(int X, int Z)> line, List<Region> regions, int days, TradeRouteMode mode, RoadGrade? grade,
        DetMap<string, bool> taken)
    {
        int count = Math.Min(MostHalts, days / HaltEvery);
        var halts = new List<RoadHalt>();
        IRng rng = world.Root.Fork("halt", route.Id.ToDiscriminator());
        for (int k = 1; k <= count; k++)
        {
            int i = k * (line.Count - 1) / (count + 1);
            Region region = regions[i];
            IRng of = rng.Fork("place", k);
            bool held = !region.Owner.IsNone;
            HaltKind kind = held && grade is not null && of.Fork("inn").Chance(grade == RoadGrade.Paved ? 0.8 : 0.45) ? HaltKind.Inn
                : mode == TradeRouteMode.River ? HaltKind.Jetty
                : region.Biome == Biome.Desert ? HaltKind.Well
                : Wildlife.IsHigh(region) || region.Biome is Biome.Glacier or Biome.Alpine ? HaltKind.Hut
                : of.Fork("kind").Pick(region.HasRiver
                    ? new[] { HaltKind.Ford, HaltKind.Ford, HaltKind.Barn, HaltKind.Tree }
                    : new[] { HaltKind.Spring, HaltKind.Barn, HaltKind.Cairn, HaltKind.Tree });
            string? name = held && Remedies.IsFree(world, region.Owner) ? NameOf(LanguageOf(world, region.Owner), of) : null;
            halts.Add(new RoadHalt(k * days / (count + 1), kind, name));
        }

        return halts;

        // Two places of one name would send a traveller to the wrong one.
        string? NameOf(NamingLanguage? language, IRng of)
        {
            for (int t = 0; language is not null && t < 8; t++)
            {
                string name = language.Place(of.Fork("name", t));
                if (taken.ContainsKey(name)) continue;
                taken[name] = true;
                return name;
            }

            return null;
        }
    }

    /// <summary>One of the beasts that kill, from the lists of the regions on the way.</summary>
    private static string? BeastOf(WorldState world, Wildlife wild, TradeRoute route, List<Region> regions)
    {
        var fierce = new List<string>();
        foreach (Region region in regions.Distinct())
        {
            foreach (Species one in wild.In(region.Id))
            {
                bool feared = one.Danger is WildDanger.Attack or WildDanger.Bite || one.Name is "wolves" or "hyenas";
                if (feared && one.Kind != WildKind.Fish && one.Name is not ("whales" or "walruses") && !fierce.Contains(one.Name)) fierce.Add(one.Name);
            }
        }

        return fierce.Count == 0 ? null : world.Root.Fork("fierce", route.Id.ToDiscriminator()).Pick(fierce);
    }

    /// <summary>Those robbed or lost on a journey along one road and no other, so that there is no doubt where it was.</summary>
    private static DetMap<EntityId, (int Count, int EventId)> Waylaid(WorldState world)
    {
        var told = new DetMap<EntityId, List<HistoryEvent>>();
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Kind != EventKind.JourneyWaylaid || entry.Year < world.EndYear - Remembered) continue;
            if (!told.TryGetValue(entry.Subject, out List<HistoryEvent>? list)) told[entry.Subject] = list = new List<HistoryEvent>();
            list!.Add(entry);
        }

        var by = new DetMap<EntityId, (int Count, int EventId)>();
        foreach (EntityId id in told.Keys)
        {
            if (id.Kind != EntityKind.Figure) continue;
            foreach (Journey journey in world.Figures[id].Journeys)
            {
                if (journey.Outcome is not (JourneyOutcome.Waylaid or JourneyOutcome.Lost) || journey.Itinerary is not { RouteIds.Count: 1 } way) continue;
                if (told[id].Find(entry => entry.Year == journey.Year) is not { } entry) continue;
                (int count, int last) = by.GetOrDefault(way.RouteIds[0], (0, 0));
                by[way.RouteIds[0]] = (count + 1, Math.Max(last, entry.Id));
            }
        }

        return by;
    }

    // -----------------------------------------------------------------------
    // Towns
    // -----------------------------------------------------------------------

    private static List<RoadTown> Towns(WorldState world, DetMap<string, int> used)
    {
        var brigands = new int?[world.Settlements.Count];
        var plague = new int?[world.Settlements.Count];
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Subject.Kind != EntityKind.Settlement) continue;
            if (entry.Kind == EventKind.BrigandageWorsened) brigands[entry.Subject.Index] = entry.Id;
            else if (entry.Kind is EventKind.PlagueBegan or EventKind.PlagueSpread) plague[entry.Subject.Index] = entry.Id;
        }

        var lords = new DetMap<EntityId, EntityId>();
        foreach (Figure figure in world.Figures)
        {
            bool ended = figure.DeathCause == DeathCause.WorldEnded;
            if (!figure.IsAlive && !ended) continue;
            foreach (OfficeHolding office in figure.Offices)
            {
                if (office.Kind == OfficeKind.Governor && (office.ToYear is null || (ended && office.ToYear == world.EndYear)) && !office.ScopeId.IsNone) lords[office.ScopeId] = figure.Id;
            }
        }

        var towns = new List<RoadTown>();
        foreach (Settlement town in world.Settlements)
        {
            if (!town.StoodToTheEnd) continue;
            bool sick = world.Outbreaks.Exists(one => one.Infected.Exists(bout => bout.SettlementId == town.Id));
            var one = new RoadTown(
                town.Id, Inns(world, town, used), town.Banditry >= Unsafe ? brigands[town.Id.Index] : null,
                sick ? plague[town.Id.Index] : null, lords.TryGetValue(town.Id, out EntityId lord) ? lord : null);
            if (one.Inns.Count > 0 || one.Brigands is not null || one.Plague is not null || one.LordId is not null) towns.Add(one);
        }

        return towns;
    }

    private static IReadOnlyList<Inn> Inns(WorldState world, Settlement town, DetMap<string, int> used)
    {
        int count = town.Tier switch { SettlementTier.City => 3, SettlementTier.Town => 2, SettlementTier.Village => 1, _ => 0 };
        if (count == 0 || !Remedies.IsFree(world, town) || LanguageOf(world, town.CivilizationId) is not { } language) return Array.Empty<Inn>();

        // The trades of a town say whether anybody lives by letting beds.
        if (town.TradesIn(world) is { } trades && !trades.Any(one => one.Trade is "innkeeper" or "taverner" && one.Steps[^1] > 0)) return Array.Empty<Inn>();
        bool port = world.Regions[town.RegionId].IsCoastal;
        var inns = new List<Inn>();
        for (int i = 0; i < count; i++)
        {
            IRng rng = world.Root.Fork("inn", town.Id.ToDiscriminator()).Fork("house", i);
            string host = language.Person(rng.Fork("host"), rng.Fork("sex").Chance(0.4) ? Sex.Female : Sex.Male);
            string sign = Remedies.Least(used, port ? Signs.Concat(SeaSigns).ToArray() : Signs, one => "sign" + one, rng.Fork("sign"));
            inns.Add(new Inn(host, sign, Remedies.Least(used, Notes, one => "note" + one, rng.Fork("note"))));
        }

        return inns;
    }

    private static NamingLanguage? LanguageOf(WorldState world, EntityId realm) =>
        (world.Names as MarkovNameGenerator)?.LanguageOf(world.CultureOf(world.Civilizations[realm]));
}
