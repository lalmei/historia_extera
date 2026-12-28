using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;

namespace HistoryEngine.World;

/// <summary>What one town made, used, sent and received of everything this year.</summary>
/// <remarks>Every number is in people: what that many use in a year. The lists go by <see cref="Good"/>.</remarks>
public sealed class TownSupply
{
    public double[] Made { get; } = new double[Markets.Goods];

    public double[] Need { get; } = new double[Markets.Goods];

    public double[] Sent { get; } = new double[Markets.Goods];

    public double[] Got { get; } = new double[Markets.Goods];

    /// <summary>The part of the food sent that its realm took.</summary>
    public double Levied { get; internal set; }

    /// <summary>What it tills beyond the ordinary, because a town on its roads is hungry.</summary>
    public double Effort { get; internal set; }

    /// <summary>What tools, salt, cloth and timber do to what its people get out of the land.</summary>
    public double Comfort { get; internal set; } = 1.0;

    /// <summary>The year it came to live more on the roads than on its own country.</summary>
    public int? FedByRoads { get; internal set; }
}

/// <summary>One good from one town to another in the last year.</summary>
/// <param name="Sent">What left. The rest was lost on the way.</param>
/// <param name="Levied">Whether the realm took it.</param>
public sealed record Shipment(EntityId FromId, EntityId ToId, Good Good, double Sent, double Arrived, bool Levied);

/// <summary>The food of the whole world in one year, in people fed.</summary>
public sealed record SupplyYear(int Year, double Made, double Sent, double Arrived, double Levied);

/// <summary>
/// Food and goods that travel along the roads (#430). Runs only with <see cref="WorldFeatures.MovedGoods"/>.
/// </summary>
/// <remarks>
/// <para><b>What one gains another gave up.</b> Without it, traffic raises the limit of the towns at both its ends. With it, the food a
/// town receives comes off the limit of the town that sent it, and part is lost on the way.</para>
/// <para><b>Trade is the most a town can pay for.</b> The trade part of <see cref="PopulationSystem.SupportFor"/> stays as a ceiling. A town
/// gets that much only if somebody within reach has it to spare.</para>
/// </remarks>
public sealed class Supply
{
    /// <summary>How many people the work of one person can feed, at the most.</summary>
    private const double Hands = 1.6;

    /// <summary>The largest share of its food that a village brings to market.</summary>
    private const double Market = 0.25;

    /// <summary>The most it can till beyond the ordinary, and how fast it comes to that and gives it up, a year.</summary>
    private const double MostEffort = 0.35, EffortUp = 0.02, EffortDown = 0.01;

    /// <summary>The share of its food a realm may take from a village, and how much a seat has to lack first.</summary>
    private const double Levy = 0.10, SeatLack = 0.04;

    /// <summary>How far ahead of its people a town buys, so that it can grow.</summary>
    private const double Ahead = 1.45;

    /// <summary>A place whose trade could feed fewer than this share of its people buys no food.</summary>
    private const double Buyer = 0.25;

    /// <summary>What a load loses over a thousand units, by land, by river and by sea. The carters and their beasts eat it.</summary>
    private const double ByLand = 0.16, ByRiver = 0.07, BySea = 0.05;

    /// <summary>The most roads one load follows, and the least that has to arrive.</summary>
    private const int Legs = 3;
    private const double LeastKept = 0.6;

    /// <summary>The share of a season's days on which carts have to get through for stores to be sent.</summary>
    private const double OpenRoad = 0.3;

    /// <summary>What the lack of each good costs, and what having all of them is worth.</summary>
    private const double NoMetal = 0.05, NoCloth = 0.02, NoSalt = 0.03, NoTimber = 0.03, Plenty = 1.04;

    /// <summary>Years before a levy is written down again for the same realm.</summary>
    private const int ToldAgain = 100;

    public DetMap<EntityId, TownSupply> Towns { get; } = new();

    /// <summary>What moved in the last year.</summary>
    public List<Shipment> Last { get; } = new();

    public List<SupplyYear> Years { get; } = new();

    /// <summary>Stores sent to starving towns over the whole history, what arrived, and how often.</summary>
    public double StoresSent { get; internal set; }

    public double StoresArrived { get; internal set; }

    public int Relieved { get; internal set; }

    internal DetMap<EntityId, int> LevyTold { get; } = new();

    // ---- What it does to a town ----

    internal SettlementSupport Apply(Settlement town, SettlementSupport own)
    {
        if (!Towns.TryGetValue(town.Id, out TownSupply? supply)) return own with { FromTrade = 0.0 };
        double yield = supply!.Comfort * (1.0 + supply.Effort);
        return own with
        {
            FromLand = own.FromLand * yield, FromSite = own.FromSite * supply.Comfort,
            FromTrade = supply.Got[(int)Good.Grain], Sent = supply.Sent[(int)Good.Grain],
        };
    }

    // ---- The year ----

    /// <summary>What everybody makes, and where it goes. Before anybody grows.</summary>
    internal void Settle(WorldState world, int year, TradeTraffic traffic, Hinterland hinterland, RouteNeighbours routes)
    {
        int count = world.Settlements.Count;
        var own = new SettlementSupport[count];
        var towns = new TownSupply?[count];
        foreach (TownSupply last in Towns.Values)
        {
            Array.Clear(last.Sent, 0, Markets.Goods);
            Array.Clear(last.Got, 0, Markets.Goods);
            last.Levied = 0.0;
        }

        foreach (Civilization realm in world.ActiveCivilizations())
        {
            Culture culture = world.CultureOf(realm);
            foreach (Settlement town in world.ActiveSettlementsOf(realm))
            {
                Region region = world.Regions[town.RegionId];
                own[town.Id.Index] = PopulationSystem.OwnSupport(
                    world, realm, culture, town, region, world.FoodOf(town, region, year), traffic.At(town.Id),
                    hinterland.ShareFor(world, town), Crafts.Shortfall(world, town, routes));
                if (!Towns.TryGetValue(town.Id, out TownSupply? supply)) Towns[town.Id] = supply = new TownSupply();
                towns[town.Id.Index] = supply;
                Make(world, town, region, supply!);
            }
        }

        Last.Clear();
        var ways = new Ways(world);

        // Goods before food: a town that sold nothing cannot buy bread.
        for (int good = (int)Good.Metal; good < Markets.Goods; good++) Share(world, towns, ways, (Good)good);
        Feed(world, own, towns, ways, year);
    }

    /// <summary>What a place makes and uses of everything but food.</summary>
    private static void Make(WorldState world, Settlement town, Region region, TownSupply supply)
    {
        double people = town.Population;
        SettlementSpecialization trade = town.Specialization;
        bool ore = region.OreRichness >= Specializations.OreThreshold;
        double seams = world.Features.Mines?.Yield(town) ?? 1.0;

        supply.Made[(int)Good.Metal] = people * (trade == SettlementSpecialization.Mining ? 12.0 * seams : ore ? 1.5 : 0.1);
        supply.Made[(int)Good.Cloth] = people * trade switch
        {
            SettlementSpecialization.Crafts => 3.0, SettlementSpecialization.Pastoral => 1.8, _ => 0.8,
        };
        supply.Made[(int)Good.Salt] = Crafts.HasSaltGround(region) ? people * 10.0 : 0.0;
        supply.Made[(int)Good.Timber] = people * (Crafts.HasTimber(world, region) ? 2.5 : 0.4);

        supply.Need[(int)Good.Metal] = people * (trade == SettlementSpecialization.Crafts ? 1.5 : 1.0);
        supply.Need[(int)Good.Cloth] = people;
        supply.Need[(int)Good.Salt] = people * (trade == SettlementSpecialization.Fishing ? 3.0 : 1.0);
        supply.Need[(int)Good.Timber] = people * (town.Tier >= SettlementTier.Town ? 1.4 : 1.0);
    }

    private void Share(WorldState world, TownSupply?[] towns, Ways ways, Good good)
    {
        int at = (int)good, count = towns.Length;
        var offers = new double[count];
        var wants = new double[count];
        for (int i = 0; i < count; i++)
        {
            if (towns[i] is not { } town) continue;
            offers[i] = Math.Max(0.0, town.Made[at] - town.Need[at]);
            wants[i] = Math.Max(0.0, town.Need[at] - town.Made[at]);
        }

        // Timber is as heavy as grain. A load of cloth, salt or iron hardly notices the road.
        Carry(world, towns, ways, good, offers, wants, good == Good.Timber ? 1.0 : 0.25, levied: false);
    }

    private void Feed(WorldState world, SettlementSupport[] own, TownSupply?[] towns, Ways ways, int year)
    {
        const int food = (int)Good.Grain;
        int count = towns.Length;
        var offers = new double[count];
        var wants = new double[count];
        for (int i = 0; i < count; i++)
        {
            if (towns[i] is not { } supply) continue;
            Settlement town = world.Settlements[i];
            double people = town.Population;
            supply.Comfort = ComfortOf(supply);
            double could = ((own[i].FromLand * (1.0 + supply.Effort)) + own[i].FromSite) * supply.Comfort;

            // The fields yield what there are hands for.
            supply.Made[food] = Math.Min(could, people * Hands);
            supply.Need[food] = people;

            double pays = own[i].FromTrade * Purse(town, supply);
            if (pays >= people * Buyer) wants[i] = Math.Min(pays, Math.Max(0.0, (people * Ahead) - could));
            if (wants[i] <= 0.0) offers[i] = Math.Max(0.0, Math.Min(supply.Made[food] - people, supply.Made[food] * (Market + supply.Effort)));
        }

        bool[] called = Carry(world, towns, ways, Good.Grain, offers, wants, 1.0, levied: false);
        for (int i = 0; i < count; i++)
        {
            if (towns[i] is not { } supply) continue;
            supply.Effort = called[i] ? Math.Min(MostEffort, supply.Effort + EffortUp) : Math.Max(0.0, supply.Effort - EffortDown);
        }

        Raise(world, own, towns, ways, year);

        double made = 0.0, sent = 0.0, arrived = 0.0, taken = 0.0;
        for (int i = 0; i < count; i++)
        {
            if (towns[i] is not { } supply) continue;
            made += supply.Made[food];
            sent += supply.Sent[food];
            arrived += supply.Got[food];
            taken += supply.Levied;
        }

        Years.Add(new SupplyYear(year, made, sent, arrived, taken));
        Tell(world, own, towns, year);
    }

    private static double ComfortOf(TownSupply supply)
    {
        double Lack(Good good) =>
            supply.Need[(int)good] <= 0.0 ? 0.0
            : DetMath.Clamp01(1.0 - ((supply.Made[(int)good] + supply.Got[(int)good]) / supply.Need[(int)good]));
        return Plenty - (NoMetal * Lack(Good.Metal)) - (NoCloth * Lack(Good.Cloth)) - (NoSalt * Lack(Good.Salt)) - (NoTimber * Lack(Good.Timber));
    }

    /// <summary>What a town that lives by a ware can pay, against one that sold all it could.</summary>
    private static double Purse(Settlement town, TownSupply supply)
    {
        int ware = town.Specialization switch
        {
            SettlementSpecialization.Mining => (int)Good.Metal,
            SettlementSpecialization.Crafts or SettlementSpecialization.Pastoral => (int)Good.Cloth,
            _ => -1,
        };
        if (ware < 0) return 1.0;
        double spare = supply.Made[ware] - supply.Need[ware];
        return spare <= 0.0 ? 0.7 : 0.7 + (0.4 * DetMath.Clamp01(2.0 * supply.Sent[ware] / spare));
    }

    /// <summary>A seat that still lacks food has it taken from the towns of the realm, whether they can spare it or not.</summary>
    private void Raise(WorldState world, SettlementSupport[] own, TownSupply?[] towns, Ways ways, int year)
    {
        const int food = (int)Good.Grain;
        foreach (Civilization realm in world.ActiveCivilizations())
        {
            if (realm.CapitalId.IsNone || !world.Settlements.Contains(realm.CapitalId)) continue;
            int seat = realm.CapitalId.Index;
            if (towns[seat] is not { } hungry) continue;
            double people = world.Settlements[seat].Population;
            double lacks = (people * Ahead) - (((own[seat].FromLand * (1.0 + hungry.Effort)) + own[seat].FromSite) * hungry.Comfort) - hungry.Got[food];
            if (lacks < people * SeatLack) continue;

            int from = 0;
            foreach (Way way in ways.From(seat))
            {
                Settlement village = world.Settlements[way.Town];
                if (village.CivilizationId != realm.Id || towns[way.Town] is not { } gives || gives.Got[food] > 0.0) continue;

                double takes = Math.Min((gives.Made[food] * Levy), lacks / way.Kept);
                if (takes < 1.0) continue;
                Move(towns, village.Id, realm.CapitalId, Good.Grain, takes, takes * way.Kept, levied: true);
                lacks -= takes * way.Kept;
                from++;
                if (lacks < 1.0) break;
            }

            if (from < 2 || (LevyTold.TryGetValue(realm.Id, out int told) && year - told < ToldAgain)) continue;
            LevyTold[realm.Id] = year;
            world.Chronicle.Record(
                year, EventKind.GrainLevied, realm.Id, obj: realm.CapitalId, location: world.Settlements[seat].RegionId,
                data: Chronicle.Data(("villages", from.ToString(CultureInfo.InvariantCulture))));
        }
    }

    /// <summary>The nearest and largest are served first. Returns who was called on and could not give enough.</summary>
    private bool[] Carry(
        WorldState world, TownSupply?[] towns, Ways ways, Good good, double[] offers, double[] wants, double weight, bool levied)
    {
        var pairs = new List<(double Rank, int To, int From, double Kept)>();
        for (int to = 0; to < wants.Length; to++)
        {
            if (wants[to] < 1.0) continue;
            double pull = world.Settlements[to].Tier switch
            {
                SettlementTier.City => 1.0, SettlementTier.Town => 0.95, SettlementTier.Village => 0.85, _ => 0.75,
            };
            foreach (Way way in ways.From(to))
            {
                double kept = 1.0 - ((1.0 - way.Kept) * weight);
                pairs.Add((kept * pull, to, way.Town, kept));
            }
        }

        pairs.Sort(static (a, b) => a.Rank != b.Rank ? b.Rank.CompareTo(a.Rank) : a.To != b.To ? a.To.CompareTo(b.To) : a.From.CompareTo(b.From));
        foreach ((_, int to, int from, double kept) in pairs)
        {
            double sent = Math.Min(offers[from], wants[to] / kept);
            if (sent < 1.0) continue;
            offers[from] -= sent;
            wants[to] -= sent * kept;
            Move(towns, world.Settlements[from].Id, world.Settlements[to].Id, good, sent, sent * kept, levied);
        }

        var called = new bool[wants.Length];
        foreach ((_, int to, int from, _) in pairs) called[from] |= wants[to] >= 5.0;
        return called;
    }

    private void Move(TownSupply?[] towns, EntityId from, EntityId to, Good good, double sent, double arrived, bool levied)
    {
        TownSupply gives = towns[from.Index]!;
        gives.Sent[(int)good] += sent;
        if (levied) gives.Levied += sent;
        towns[to.Index]!.Got[(int)good] += arrived;
        Last.Add(new Shipment(from, to, good, sent, arrived, levied));
    }

    private void Tell(WorldState world, SettlementSupport[] own, TownSupply?[] towns, int year)
    {
        for (int i = 0; i < towns.Length; i++)
        {
            if (towns[i] is not { FedByRoads: null } supply) continue;
            Settlement town = world.Settlements[i];
            double got = supply.Got[(int)Good.Grain];
            if (town.Tier < SettlementTier.Town || got <= own[i].FromLand + own[i].FromSite) continue;

            supply.FedByRoads = year;
            Shipment most = Last.Where(one => one.Good == Good.Grain && one.ToId == town.Id).OrderByDescending(one => one.Arrived).First();
            world.Chronicle.Record(year, EventKind.FedByRoads, town.Id, obj: most.FromId, location: town.RegionId);
        }
    }

    /// <summary>
    /// Towns of the same realm or of an ally, one open road away, send part of their stores to one whose harvest failed. Needs
    /// <see cref="WorldFeatures.HardSeasons"/> too.
    /// </summary>
    internal void Relieve(WorldState world, HardSeasons seasons, Settlement town, TownStores stores, int quarter, int year)
    {
        double missing = Math.Max(0.0, 0.5 - stores.OwedFor - stores.Filled) * town.Population;
        if (missing < 1.0) return;

        double had = missing;
        double most = 0.0;
        EntityId first = EntityId.None;
        Civilization realm = world.Civilizations[town.CivilizationId];
        foreach (TradeRoute route in TradeRoutes.From(world, town.Id))
        {
            Settlement giver = world.Settlements[route.SettlementAId == town.Id ? route.SettlementBId : route.SettlementAId];
            if (!giver.IsActive || giver.Population == 0) continue;
            if (giver.CivilizationId != realm.Id && !Diplomacy.AreAllied(realm, world.Civilizations[giver.CivilizationId])) continue;
            if (Math.Min(Open(world, town, quarter), Open(world, giver, quarter)) < OpenRoad) continue;

            // Nobody gives away more than half of what it could keep, nor what its own dead of the year are waiting for.
            TownStores kept = seasons.Of(giver);
            double spare = (kept.Filled - (0.5 * seasons.Room(giver))) * giver.Population;
            if (kept.Owed > 0 || spare < 1.0) continue;

            double arrives = Ways.Kept(world, route), sent = Math.Min(spare, missing / arrives);
            kept.Filled -= sent / giver.Population;
            stores.Filled += sent * arrives / town.Population;
            missing -= sent * arrives;
            StoresSent += sent;
            StoresArrived += sent * arrives;
            if (sent > most) (most, first) = (sent, giver.Id);
            if (missing < 1.0) break;
        }

        if (first.IsNone) return;
        Relieved++;
        if (town.Tier < SettlementTier.Town || missing > had * 0.5 || stores.Owed < town.Population * 0.03) return;
        world.Chronicle.Record(year, EventKind.StoresSent, first, obj: town.Id, location: town.RegionId);
    }

    private static double Open(WorldState world, Settlement town, int quarter) =>
        world.SeasonPlaceOf(world.Regions[town.RegionId]).Open[quarter];

    /// <summary>A town within reach, and how much of a load of grain gets there.</summary>
    internal readonly record struct Way(int Town, double Kept);

    /// <summary>Which towns a load can come from, over at most <see cref="Legs"/> roads.</summary>
    internal sealed class Ways
    {
        private readonly List<(int Town, double Kept)>?[] _roads;
        private readonly IReadOnlyList<Way>?[] _found;

        internal Ways(WorldState world)
        {
            _roads = new List<(int, double)>?[world.Settlements.Count];
            _found = new IReadOnlyList<Way>?[world.Settlements.Count];
            foreach (TradeRoute route in world.ActiveTradeRoutes())
            {
                Settlement a = world.Settlements[route.SettlementAId], b = world.Settlements[route.SettlementBId];
                double kept = Kept(world, route);
                (_roads[a.Id.Index] ??= new()).Add((b.Id.Index, kept));
                (_roads[b.Id.Index] ??= new()).Add((a.Id.Index, kept));
            }
        }

        /// <summary>What is left of a load of grain after one road.</summary>
        internal static double Kept(WorldState world, TradeRoute route)
        {
            Settlement a = world.Settlements[route.SettlementAId], b = world.Settlements[route.SettlementBId];
            double rate = route.Mode switch { TradeRouteMode.Coastal => BySea, TradeRouteMode.River => ByRiver, _ => ByLand };
            return 1.0 - (rate * world.Distance(a.X, a.Z, b.X, b.Z) / 1000.0);
        }

        /// <summary>The nearest first.</summary>
        internal IReadOnlyList<Way> From(int town)
        {
            if (_found[town] is { } known) return known;

            var best = new double[_roads.Length];
            best[town] = 1.0;
            var edge = new List<int> { town };
            for (int leg = 0; leg < Legs && edge.Count > 0; leg++)
            {
                var next = new List<int>();
                var before = edge.Select(at => best[at]).ToArray();
                for (int i = 0; i < edge.Count; i++)
                {
                    foreach ((int other, double kept) in _roads[edge[i]] ?? (IReadOnlyList<(int, double)>)Array.Empty<(int, double)>())
                    {
                        double whole = before[i] * kept;
                        if (whole < LeastKept || whole <= best[other]) continue;
                        best[other] = whole;
                        if (!next.Contains(other)) next.Add(other);
                    }
                }

                edge = next;
            }

            var found = new List<Way>();
            for (int i = 0; i < best.Length; i++)
            {
                if (i != town && best[i] > 0.0) found.Add(new Way(i, best[i]));
            }

            found.Sort(static (a, b) => a.Kept != b.Kept ? b.Kept.CompareTo(a.Kept) : a.Town.CompareTo(b.Town));
            return _found[town] = found;
        }
    }
}
