using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Terrain;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Establishes, measures and closes the commercial links, and spends on the ground under them.
/// </summary>
/// <remarks>
/// <para><b>Routes are economic facts before they are lines on the ground.</b> This system chooses
/// endpoints and a preferred transport corridor from settlement size, specialization, access,
/// distance and politics. It does not pathfind: where a road runs is a terrain question and belongs
/// to <see cref="Roads"/> under <c>World/</c>. A route with no road is still a route — most of them
/// never earn one — so the demand exists before, and independently of, anything built to serve it.
/// </para>
///
/// <para><b>Degree is bounded.</b> Sorting all viable pairs by strength and then filling a small
/// capacity per settlement produces a legible network of hubs and spokes instead of a complete
/// graph in which every town trades directly with every other town.</para>
///
/// <para><b>Decline has hysteresis.</b> War and abandonment close a route immediately; ordinary
/// economic weakness must persist for years. That preserves established corridors through one
/// poor harvest and gives the chronicle a route history rather than yearly flicker.</para>
///
/// <para>Samples no terrain, road-building included: water access is a fact derived during
/// worldgen, and a road is searched over the grid hydrology already paid for.</para>
/// </remarks>
public sealed class TradeRouteSystem : ISystem
{
    /// <summary>Longest direct commercial link; longer journeys emerge as chains of routes.</summary>
    public const double MaximumDistance = 1600.0;

    /// <summary>Strength at which a new route is worth establishing.</summary>
    internal const double FormationThreshold = 0.50;

    /// <summary>Traffic below this begins a sustained decline.</summary>
    private const double DeclineThreshold = 0.36;

    /// <summary>Traffic above this is notable prosperity.</summary>
    private const double ProsperityThreshold = 0.70;

    /// <summary>Weak years tolerated before an established connection is closed.</summary>
    private const int ClosureDelay = 8;

    /// <summary>How much of a route a fully lawless end can strangle. A town given over to brigands
    /// keeps a fifth of its trade; total banditry never quite kills a route outright.</summary>
    private const double BanditryTradePenalty = 0.8;

    /// <summary>
    /// Years between searches for new links. Existing routes are still measured every year;
    /// formation waits at most four years and avoids an all-pairs scan on every tick.
    /// </summary>
    private const int FormationInterval = 5;

    private sealed record Candidate(Settlement A, Settlement B, double Strength);

    public string Name => "trade-routes";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;

        bool[] yards = Yards(world);
        Maintain(world, year, yards);
        if ((year - world.StartYear) % FormationInterval == 0) Establish(world, year, yards);
    }

    /// <summary>
    /// Which realms have a working shipyard this year, indexed by civilization (#259).
    /// </summary>
    /// <remarks>
    /// <para><b>Hulls are the realm's, not the town's.</b> A ship built in one harbour sailed out of
    /// every harbour of the crown that paid for it, so the question a quay asks is whether any town
    /// of its realm keeps shipwrights today — <see cref="Crafts.Supports"/>, the knowing and the
    /// ground and the market together — and not whether its own does.</para>
    ///
    /// <para>Read once a year, before any route is measured, so every route sees the same answer
    /// whatever order it is reached in. A yard lost this year is gone from next year's traffic.</para>
    /// </remarks>
    internal static bool[] Yards(WorldState world)
    {
        var yards = new bool[world.Civilizations.Count];

        foreach (Settlement settlement in world.Settlements)
        {
            if (!settlement.IsActive || settlement.CivilizationId.IsNone) continue;

            int realm = settlement.CivilizationId.Index;
            if (yards[realm] || !settlement.Holds(Craft.Shipwright)) continue;

            yards[realm] = Crafts.Supports(world, settlement, Craft.Shipwright);
        }

        return yards;
    }

    private static void Maintain(WorldState world, int year, bool[] yards)
    {
        foreach (TradeRoute route in world.ActiveTradeRoutes())
        {
            Settlement a = world.Settlements[route.SettlementAId];
            Settlement b = world.Settlements[route.SettlementBId];

            if (!a.IsActive || !b.IsActive)
            {
                Close(world, route, a, b, year, "after one of its settlements was abandoned");
                continue;
            }

            if (Diplomacy.AtWar(world, a.CivilizationId, b.CivilizationId))
            {
                Close(world, route, a, b, year, "when war closed the way");
                continue;
            }

            double strength = Strength(world, a, b, yards);
            route.Traffic = strength;
            route.Hulled = Hulled(a, b, yards);
            RouteWays.Keep(world, route, year);
            if (strength > route.PeakTraffic) route.PeakTraffic = strength;

            if (strength < DeclineThreshold)
            {
                route.YearsDeclining++;

                if (route.Status != TradeRouteStatus.Declining)
                {
                    route.Status = TradeRouteStatus.Declining;
                    Record(world, year, EventKind.TradeRouteDeclined, route, a, b);
                }

                if (route.YearsDeclining >= ClosureDelay)
                {
                    Close(
                        world,
                        route,
                        a,
                        b,
                        year,
                        $"after {ClosureDelay} years of failing traffic");
                }

                continue;
            }

            route.YearsDeclining = 0;
            Construct(world, route, a, b, year);

            if (strength >= ProsperityThreshold)
            {
                if (route.Status != TradeRouteStatus.Prosperous)
                {
                    route.Status = TradeRouteStatus.Prosperous;
                    Record(world, year, EventKind.TradeRouteFlourished, route, a, b);
                }
            }
            else
            {
                route.Status = TradeRouteStatus.Active;
            }
        }
    }

    private static void Establish(WorldState world, int year, bool[] yards)
    {
        var candidates = new List<Candidate>();
        var degree = new int[world.Settlements.Count];
        var connected = new bool[world.Settlements.Count, world.Settlements.Count];

        foreach (TradeRoute route in world.ActiveTradeRoutes())
        {
            int a = route.SettlementAId.Index;
            int b = route.SettlementBId.Index;
            degree[a]++;
            degree[b]++;
            connected[a, b] = true;
            connected[b, a] = true;
        }

        for (int i = 0; i < world.Settlements.Count; i++)
        {
            Settlement a = world.Settlements[i];
            if (Capacity(a) == 0) continue;

            for (int j = i + 1; j < world.Settlements.Count; j++)
            {
                Settlement b = world.Settlements[j];
                if (Capacity(b) == 0 || connected[i, j]) continue;

                double strength = Strength(world, a, b, yards);
                if (strength >= FormationThreshold) candidates.Add(new Candidate(a, b, strength));
            }
        }

        candidates.Sort(static (left, right) =>
        {
            int byStrength = right.Strength.CompareTo(left.Strength);
            if (byStrength != 0) return byStrength;

            int byA = left.A.Id.CompareTo(right.A.Id);
            return byA != 0 ? byA : left.B.Id.CompareTo(right.B.Id);
        });

        foreach (Candidate candidate in candidates)
        {
            int a = candidate.A.Id.Index;
            int b = candidate.B.Id.Index;

            if (degree[a] >= Capacity(candidate.A)
                || degree[b] >= Capacity(candidate.B)
                || connected[a, b])
            {
                continue;
            }

            EntityId id = world.TradeRoutes.NextId;
            var route = new TradeRoute(
                id,
                candidate.A.Id,
                candidate.B.Id,
                Mode(world, candidate.A, candidate.B),
                year,
                candidate.Strength)
            {
                Status = candidate.Strength >= ProsperityThreshold
                    ? TradeRouteStatus.Prosperous
                    : TradeRouteStatus.Active,
                Hulled = Hulled(candidate.A, candidate.B, yards),
            };

            world.TradeRoutes.Add(route);
            RouteWays.Keep(world, route, year);
            degree[a]++;
            degree[b]++;
            connected[a, b] = true;
            connected[b, a] = true;

            var data = Chronicle.Data(
                ("mode", ModePhrase(route.Mode)),
                ("traffic", Percent(route.Traffic)));

            world.Chronicle.Record(
                year,
                EventKind.TradeRouteOpened,
                route.Id,
                obj: route.SettlementAId,
                location: route.SettlementBId,
                extra: WorkingLives.Lead(world, EventKind.TradeRouteOpened, candidate.A, candidate.B, year, WorkingLives.Trade),
                data: data);
        }
    }

    /// <summary>
    /// Spends on the ground under a link that has carried enough, for long enough.
    /// </summary>
    /// <remarks>
    /// <para><b>This system decides when; it does not decide where.</b> The path is cut by
    /// <see cref="Roads"/> under <c>World/</c>, because finding it reads terrain and nothing under
    /// <c>Systems/</c> may — see <c>TerrainDisciplineTests</c>. What is decided here is the only
    /// part that is economics: whether the traffic warrants the work.</para>
    ///
    /// <para><b>Only a route in good health builds.</b> The call sits after the decline branch, so
    /// a corridor whose traffic has fallen below the sustaining level does not start a road in the
    /// year it began failing. Peak traffic is what qualifies it, so the road answers to what the
    /// link has sustained rather than to one exceptional year.</para>
    ///
    /// <para><b>Nothing else in the simulation reads the result.</b> Roads are economic geometry
    /// for now: they change no capacity, no travel time and no army's route. That is deliberate —
    /// a road that fed back into carrying capacity would double-count the traffic that already
    /// feeds it. When something does consume them, it will be because a measurement asked for it.
    /// </para>
    /// </remarks>
    private static void Construct(
        WorldState world, TradeRoute route, Settlement a, Settlement b, int year)
    {
        if (Roads.DeservesRoad(route))
        {
            route.RoadSurveyed = true;

            Road? road = Roads.Cut(world, route, RoadGrade.Track, year);

            // No way over the ground at all: the two towns trade across water the engine has no
            // ships for. The link stands and stays unroaded, which is the honest record.
            if (road is null) return;

            route.Road = road;

            world.Chronicle.Record(
                year,
                EventKind.RoadBuilt,
                route.Id,
                obj: a.Id,
                location: b.Id,
                extra: WorkingLives.Lead(world, EventKind.RoadBuilt, a, b, year, WorkingLives.Roadwork));

            return;
        }

        if (!Roads.DeservesPaving(world, route, year)) return;

        double before = route.Road!.Length;
        int stood = year - route.Road.BuiltYear;
        Road? paved = Roads.Cut(world, route, RoadGrade.Paved, year);
        if (paved is null) return;

        route.Road = paved;

        // The saving is the whole point of the upgrade and the only thing that distinguishes a
        // paved road from the track it replaced, so it is what the chronicle line reports. Where
        // the engineered line is no shorter — flat, dry country, where there was nothing to cut
        // through — the slot is simply absent rather than reported as nothing gained.
        double saved = before - paved.Length;

        // How long the track stood is the fact that makes an upgrade read as history rather than
        // as the same decision twice, so it is always reported; the saving is reported only where
        // the engineered line actually found one.
        var record = Chronicle.Data(
            ("stood", Chronicle.Years(stood)));

        if (saved > 0.0 && before > 0.0) record["saved"] = Percent(saved / before);

        world.Chronicle.Record(
            year,
            EventKind.RoadPaved,
            route.Id,
            obj: a.Id,
            location: b.Id,
            extra: WorkingLives.Lead(world, EventKind.RoadPaved, a, b, year, WorkingLives.Roadwork),
            data: record);
    }

    /// <summary>Economic strength of one direct connection, in [0, 1].</summary>
    /// <remarks>
    /// <paramref name="saltWeight"/> is there so a test can ask what the same pair would score
    /// without the salt term (#272); the system always passes the default.
    /// </remarks>
    internal static double Strength(
        WorldState world, Settlement a, Settlement b, bool[] yards, double saltWeight = SaltWeight)
    {
        if (!a.IsActive || !b.IsActive || Capacity(a) == 0 || Capacity(b) == 0) return 0.0;

        // The straight line even where the world has real ways (WorldConfig.RealWays): those are
        // for travel and war.
        double distance = world.Distance(a.X, a.Z, b.X, b.Z);
        if (distance > MaximumDistance) return 0.0;

        Civilization realmA = world.Civilizations[a.CivilizationId];
        Civilization realmB = world.Civilizations[b.CivilizationId];
        if (!realmA.IsActive || !realmB.IsActive) return 0.0;
        if (Diplomacy.Closed(world, realmA.Id, realmB.Id)) return 0.0;

        double distanceScore = 1.0 - DetMath.InverseLerp(world.Config.RegionSize, MaximumDistance, distance);
        double size = (TierWeight(a.Tier) + TierWeight(b.Tier)) * 0.5;
        double specialization =
            (SpecializationWeight(a.Specialization) + SpecializationWeight(b.Specialization)) * 0.5;
        double mercantile =
            (world.CultureOf(realmA).Values.Mercantile + world.CultureOf(realmB).Values.Mercantile) * 0.5;
        double politics = realmA.Id == realmB.Id
            ? 1.0
            : DetMath.InverseLerp(
                -0.25,
                0.45,
                (Diplomacy.Relation(realmA, realmB) + Diplomacy.Relation(realmB, realmA)) * 0.5);

        // Water access is a fact about the two towns, not about the two regions they sit in. A
        // route runs between quays, and before M10 a settlement an hour's walk from the coast
        // counted exactly as coastal as one on it, because the region it stood in touched the sea
        // somewhere. Both ends have to have the water for it to be a water route, so the pair
        // takes the weaker end.
        //
        // The sea half needs hulls (#259). Either end's realm will do, since a ship that calls at a
        // quay need not have been built by the quay's crown; with neither, a coast carries what a
        // river or a road would, and the harbour is a beach.
        bool hulls = Hulled(a, b, yards);
        double accessA = WaterAccess(world, a, hulls);
        double accessB = WaterAccess(world, b, hulls);
        double access = Math.Max(
            Math.Min(accessA, accessB),
            PartialWaterAccess * Math.Max(accessA, accessB));

        double complement = a.Specialization != b.Specialization ? 1.0 : 0.0;
        double tradeHub = a.Specialization == SettlementSpecialization.Trade
                          || b.Specialization == SettlementSpecialization.Trade
            ? 1.0
            : 0.0;

        double worth = DetMath.Clamp01(
            (distanceScore * 0.25)
            + (size * 0.20)
            + (specialization * 0.14)
            + (mercantile * 0.12)
            + (politics * 0.10)
            + (access * 0.09)
            + (complement * 0.06)
            + (tradeHub * 0.04)
            + (Salt(world, a, b) * saltWeight));

        // A route is only as safe as its unsafest end. Brigandage on the roads around either town
        // takes a bite out of everything the route would otherwise carry, which is the cost the
        // unrest system exists to make the world feel — trade is where discontent is paid for. The
        // penalty rides the settlement's banditry and recovers with it, so a route through a
        // quieted country climbs back on its own rather than needing to be re-established.
        worth = DetMath.Clamp01(worth * Markets.Worth(world, a, b));

        double security = Math.Min(Security(a), Security(b));
        if (world.Features.HardSeasons is not null) worth = DetMath.Clamp01(worth * HardSeasons.Passage(world, a, b, access >= PartialWaterAccess));
        return worth * security;
    }

    /// <summary>What a salt source adds to a route's worth, at full pull (#272).</summary>
    /// <remarks>
    /// On top of the eight terms that already sum to one, so a salt route stands where it would
    /// otherwise fall short of <see cref="FormationThreshold"/> and an ordinary pair is not rescored.
    /// </remarks>
    internal const double SaltWeight = 0.08;

    /// <summary>How hard a saltless town that is not a fishing town pulls toward a salt town.</summary>
    private const double TableSalt = 0.5;

    /// <summary>
    /// Whether one end makes salt and the other must buy it, in [0, 1] (#272).
    /// </summary>
    /// <remarks>
    /// <para><b>A salt source is a reason for a route to exist at all.</b> Every household needed
    /// salt and most places could not make it, so a pan or a spring drew roads the way no ordinary
    /// town did. Read off the ground (<see cref="Crafts.HasSaltGround"/>), not off the salters in
    /// the record, because the ground is what the road was for.</para>
    ///
    /// <para><b>A fishing town pulls hardest</b>, because its trade stands on salt reaching it — see
    /// <see cref="Crafts.Serves"/> — and a table only seasons with it. Two salt towns have nothing
    /// to sell each other, and two saltless ones nothing to buy.</para>
    ///
    /// <para><b>Unless its catch dries in the wind.</b> A fishing town on a cold coast keeps its
    /// catch without salt (<see cref="Crafts.DriesInTheWind"/>), so its trade does not stand on
    /// the road and it pulls as a table does.</para>
    /// </remarks>
    internal static double Salt(WorldState world, Settlement a, Settlement b)
    {
        bool saltA = Crafts.HasSaltGround(world.Regions[a.RegionId]);
        bool saltB = Crafts.HasSaltGround(world.Regions[b.RegionId]);
        if (saltA == saltB) return 0.0;

        Settlement buyer = saltA ? b : a;
        bool catchNeedsSalt = buyer.Specialization == SettlementSpecialization.Fishing
                              && !Crafts.DriesInTheWind(world.Regions[buyer.RegionId]);
        return catchNeedsSalt ? 1.0 : TableSalt;
    }

    /// <summary>How much of a town's trade survives the lawlessness around it, in [0, 1].</summary>
    private static double Security(Settlement settlement) =>
        DetMath.Clamp01(1.0 - (BanditryTradePenalty * settlement.Banditry));

    internal static int Capacity(Settlement settlement)
    {
        if (!settlement.IsActive) return 0;

        return settlement.Tier switch
        {
            SettlementTier.City => 5,
            SettlementTier.Town => 3,
            SettlementTier.Village => 1,
            _ => 0,
        };
    }

    private static double TierWeight(SettlementTier tier) => tier switch
    {
        SettlementTier.City => 1.0,
        SettlementTier.Town => 0.65,
        SettlementTier.Village => 0.25,
        _ => 0.0,
    };

    private static double SpecializationWeight(SettlementSpecialization specialization) =>
        specialization switch
        {
            SettlementSpecialization.Trade => 1.0,
            SettlementSpecialization.Crafts => 0.80,
            SettlementSpecialization.Mining => 0.72,
            SettlementSpecialization.Fishing => 0.60,
            SettlementSpecialization.Shrine => 0.52,
            SettlementSpecialization.Farming => 0.34,
            SettlementSpecialization.Pastoral => 0.30,
            _ => 0.10,
        };

    /// <summary>
    /// How much water a settlement itself has, in [0, 1] — sheltered sea first, then river.
    /// </summary>
    /// <remarks>
    /// Sea outranks river where a town has both, because a hull that can work a coast can carry
    /// more than one that works a reach. Shelter weights the sea term for the same reason it
    /// weights a harbour when the site was chosen: an exposed shore is somewhere ships pass, not
    /// somewhere they call.
    ///
    /// <para>The sea counts only where there are hulls to work it (#259): a realm, at either end
    /// of the route, that keeps a yard. A river's boats are anybody's and are not asked about.</para>
    /// </remarks>
    private static double WaterAccess(WorldState world, Settlement settlement, bool hulls)
    {
        Hydrology hydrology = world.Terrain.Hydrology;

        double sea = hulls
            ? hydrology.SeaAccess(settlement.X, settlement.Z) * hydrology.ShelterAt(settlement.X, settlement.Z)
            : 0.0;
        double river = hydrology.RiverAccess(settlement.X, settlement.Z) * RiverAgainstSea;

        return DetMath.Clamp01(Math.Max(sea, river));
    }

    /// <summary>What a river is worth against a sheltered coast, for carrying goods.</summary>
    private const double RiverAgainstSea = 0.85;

    /// <summary>What water at one end of a route is worth when the other end has none.</summary>
    private const double PartialWaterAccess = 0.35;

    /// <summary>Whether a realm at either end of a route has a working yard this year.</summary>
    private static bool Hulled(Settlement a, Settlement b, bool[] yards) =>
        yards[a.CivilizationId.Index] || yards[b.CivilizationId.Index];

    private static TradeRouteMode Mode(WorldState world, Settlement a, Settlement b)
    {
        Hydrology hydrology = world.Terrain.Hydrology;

        bool coastal = hydrology.IsCoast(a.X, a.Z) && hydrology.IsCoast(b.X, b.Z);
        if (coastal) return TradeRouteMode.Coastal;

        bool river = hydrology.IsRiver(a.X, a.Z) && hydrology.IsRiver(b.X, b.Z);
        if (river) return TradeRouteMode.River;

        return TradeRouteMode.Overland;
    }

    private static void Close(
        WorldState world,
        TradeRoute route,
        Settlement a,
        Settlement b,
        int year,
        string cause)
    {
        route.EndedYear = year;
        route.Status = TradeRouteStatus.Closed;
        route.Traffic = 0.0;

        Record(
            world,
            year,
            EventKind.TradeRouteClosed,
            route,
            a,
            b,
            Chronicle.Data(("cause", cause)));
    }

    private static void Record(
        WorldState world,
        int year,
        EventKind kind,
        TradeRoute route,
        Settlement a,
        Settlement b,
        DetMap<string, string>? data = null) =>
        world.Chronicle.Record(
            year,
            kind,
            route.Id,
            obj: a.Id,
            location: b.Id,
            data: data ?? Chronicle.Data(("traffic", Percent(route.Traffic))));

    private static string Percent(double traffic) =>
        ((int)(traffic * 100.0)).ToString(CultureInfo.InvariantCulture) + "%";

    private static string ModePhrase(TradeRouteMode mode) => mode switch
    {
        TradeRouteMode.River => "by river",
        TradeRouteMode.Coastal => "along the coast",
        _ => "overland",
    };
}
