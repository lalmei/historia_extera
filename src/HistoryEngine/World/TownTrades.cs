using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>The kind of work a trade belongs to. A way to sort a list, with no body behind it.</summary>
public enum TradeFamily
{
    Fields = 0,
    Herds = 1,
    Wood = 2,
    Building = 3,
    Mines = 4,
    Metal = 5,
    Fire = 6,
    Cloth = 7,
    Leather = 8,
    Table = 9,
    Care = 10,
    Letters = 11,
    Roads = 12,
    Water = 13,
    Civic = 14,
}

/// <summary>
/// What a trade can ask of a place. A trade asks for all of what it names.
/// </summary>
/// <remarks>
/// A closed list on purpose: each is a reading of the region, the routes or the town that the engine
/// already makes, so no trade can stand on something the world does not have.
/// </remarks>
[Flags]
public enum TradeNeed : long
{
    None = 0,
    Ore = 1L << 0,
    Fuel = 1L << 1,
    Stone = 1L << 2,

    /// <summary>Woods around the town itself.</summary>
    Woods = 1L << 3,

    /// <summary>Woods here or one route away.</summary>
    Timber = 1L << 4,
    Wool = 1L << 5,
    Hides = 1L << 6,
    Grain = 1L << 7,

    /// <summary>The town's own fields bear crops in quantity.</summary>
    Fields = 1L << 8,

    /// <summary>Grazing around the town: open country, or a place that lives by its herds.</summary>
    Pasture = 1L << 9,
    Clay = 1L << 10,
    RunningWater = 1L << 11,
    Coast = 1L << 12,
    Seagoing = 1L << 13,

    /// <summary>A place that lives by fishing.</summary>
    Fishery = 1L << 14,
    SaltGround = 1L << 15,

    /// <summary>Salt, or a cold sea wind: a way to keep a catch.</summary>
    Curing = 1L << 16,
    Wealth = 1L << 17,
    Connected = 1L << 18,
    Junction = 1L << 19,
    Market = 1L << 20,
    Sand = 1L << 21,
    Library = 1L << 22,

    /// <summary>A place that lives by its mine, on ore of its own.</summary>
    Mine = 1L << 23,

    /// <summary>Warm enough for vines, with rain enough and not too much.</summary>
    Vines = 1L << 24,
    Walls = 1L << 25,

    /// <summary>The seat of a realm.</summary>
    Seat = 1L << 26,

    /// <summary>A faith that has priests.</summary>
    Priests = 1L << 27,
}

/// <summary>One trade a town can have.</summary>
/// <param name="Id">What the export calls it.</param>
/// <param name="Weight">What it is worth in a place that has it, against the others there.</param>
/// <param name="OnTheLand">
/// Whether it is a way to live off the country, counted in households, rather than one that sells its
/// work, counted in shops.
/// </param>
/// <param name="Craft">The recorded craft it is, if it is one. The gate and the weight are then that craft's.</param>
/// <param name="Requires">Trades of the same town it cannot do without.</param>
/// <param name="Mainstay">
/// Whether it is what the place is there for: the miners of a mining town. Counted in households, out of a
/// share of its own that the fields do not take part in.
/// </param>
public sealed record TownTrade(
    string Id,
    TradeFamily Family,
    double Weight,
    SettlementTier Tier,
    TradeNeed Needs,
    bool OnTheLand,
    Craft Craft,
    IReadOnlyList<string> Requires,
    bool Mainstay = false);

/// <summary>
/// The trades a town's people live by, worked out from its size and its situation.
/// </summary>
/// <remarks>
/// <para><b>The company is in the population, not in the figures.</b> <see cref="Crafts.Practitioners"/>
/// says so of the recorded crafts. The record names about one craftsman for two villages, so a page that
/// lists named people shows a village with no smith, no miller and no ploughman. This is the rest of them:
/// how many households live off the land and how, and how many shops sell what they make or do.</para>
///
/// <para><b>Nothing here is rolled, and nothing reads it back.</b> No draw, no event, and no decision of
/// any system. A history with these lists is the same history without them, and the page says that they
/// are worked out. A trade that should change a world belongs in <see cref="Entities.Craft"/>.</para>
///
/// <para><b>One gate for one trade.</b> The recorded crafts are in the table by reference: whether a town
/// has a dyer is asked of <see cref="Crafts.Weight"/> and nowhere else.</para>
///
/// <para><b>A town has no more trades than it can feed.</b> The shops are shared out by weight and a trade
/// whose share rounds to nothing is not there, which is what makes a village a village without a rule
/// saying which trades villages have.</para>
/// </remarks>
public static class TownTrades
{
    /// <summary>People in a household.</summary>
    private const double Household = 5.0;

    /// <summary>How many live off the land in a place of so many people.</summary>
    /// <remarks>
    /// 85% in a hamlet, where everybody ploughs, 70% in a village, 27% in a town of 1,900, and 8% in a
    /// city, which still has its gardens and the fields under its walls. Read between the points and not by
    /// tier, so that nobody leaves the plough because of one birth.
    /// </remarks>
    private static readonly (double People, double Living)[] OfTheLand =
        { (90, 76.5), (180, 126), (700, 490), (1_900, 513), (5_600, 448) };

    /// <summary>How many live by the mine, in a place of so many people that is known for it.</summary>
    /// <remarks>
    /// 45% of a hamlet, 36% of a town of 1,000 and 10% of a city of 10,000: an estimate, and the decision log says
    /// what it stands on. The part falls as the place comes to live by more than one thing, but the number never
    /// does, so no place loses miners by growing.
    /// </remarks>
    private static readonly (double People, double Living)[] OfTheMine =
        { (100, 45), (400, 160), (1_000, 360), (4_000, 800), (10_000, 1_000) };

    /// <summary>The same of fishing, which holds a bigger part of a town than a mine does.</summary>
    /// <remarks>
    /// 45% up to 1,300 people and 37% of 2,500, a little under two great fishing ports of 1565: 52% of the
    /// households of Hastings and 42% of those of Rye. Above that nothing was found, and it is a guess.
    /// </remarks>
    private static readonly (double People, double Living)[] OfTheSea =
        { (100, 45), (1_300, 585), (2_500, 925), (4_000, 1_200), (10_000, 1_500) };

    private const SettlementTier H = SettlementTier.Hamlet;
    private const SettlementTier V = SettlementTier.Village;
    private const SettlementTier T = SettlementTier.Town;
    private const SettlementTier C = SettlementTier.City;

    /// <summary>Every trade, by family. Order decides ties and nothing else.</summary>
    /// <remarks>
    /// Weights are a shape, as the first ones in <see cref="Crafts"/> were: a trade every town has several
    /// of is worth more than one it has a single house of. They were set against the craft weights, which
    /// are measured, and the decision log has what comes out.
    /// </remarks>
    public static IReadOnlyList<TownTrade> All { get; } = new[]
    {
        Land("ploughman", TradeFamily.Fields, 1.00, H, TradeNeed.Fields),
        Land("gardener", TradeFamily.Fields, 0.22, H),
        Land("haymaker", TradeFamily.Fields, 0.14, H, TradeNeed.Pasture),
        Land("orchardist", TradeFamily.Fields, 0.17, H, TradeNeed.Fields),
        Land("flaxgrower", TradeFamily.Fields, 0.12, V, TradeNeed.Fields | TradeNeed.RunningWater),
        Land("vinedresser", TradeFamily.Fields, 0.22, H, TradeNeed.Vines),
        Shop("beekeeper", TradeFamily.Fields, 0.12, V, TradeNeed.Fields),

        Land("shepherd", TradeFamily.Herds, 0.36, H, TradeNeed.Pasture),
        Land("cowherd", TradeFamily.Herds, 0.28, H, TradeNeed.Pasture),
        Land("goatherd", TradeFamily.Herds, 0.14, H, TradeNeed.Stone),
        Land("swineherd", TradeFamily.Herds, 0.16, H, TradeNeed.Woods),
        Shop("horsebreeder", TradeFamily.Herds, 0.09, T, TradeNeed.Pasture | TradeNeed.Connected),
        Land("hunter", TradeFamily.Herds, 0.17, H, TradeNeed.Woods),

        Land("woodcutter", TradeFamily.Wood, 0.22, H, TradeNeed.Woods),
        Shop("pitchburner", TradeFamily.Wood, 0.11, V, TradeNeed.Woods),
        Of(Craft.CharcoalBurner, TradeFamily.Wood),
        Of(Craft.Carpenter, TradeFamily.Wood),
        Shop("sawyer", TradeFamily.Wood, 0.30, V, TradeNeed.Woods),
        Shop("joiner", TradeFamily.Wood, 0.32, T, TradeNeed.Timber, "carpenter"),
        Shop("cabinetmaker", TradeFamily.Wood, 0.10, T, TradeNeed.Timber | TradeNeed.Wealth, "joiner"),
        Shop("turner", TradeFamily.Wood, 0.15, V, TradeNeed.Timber),
        Of(Craft.Cooper, TradeFamily.Wood),
        Of(Craft.Wheelwright, TradeFamily.Wood),
        Shop("basketmaker", TradeFamily.Wood, 0.22, H, TradeNeed.RunningWater),
        Shop("millwright", TradeFamily.Wood, 0.05, T, TradeNeed.None, "carpenter", "miller"),
        Shop("bowyer", TradeFamily.Wood, 0.10, T, TradeNeed.Timber),

        Land("quarryman", TradeFamily.Building, 0.12, V, TradeNeed.Stone),
        Of(Craft.Mason, TradeFamily.Building),
        Shop("stonecutter", TradeFamily.Building, 0.22, T, TradeNeed.Stone, "mason"),
        Shop("limeburner", TradeFamily.Building, 0.14, V, TradeNeed.Stone | TradeNeed.Fuel),
        Shop("plasterer", TradeFamily.Building, 0.14, T, TradeNeed.None, "limeburner"),
        Shop("thatcher", TradeFamily.Building, 0.26, H, TradeNeed.Grain),
        Shop("tiler", TradeFamily.Building, 0.20, T, TradeNeed.None, "tilemaker"),
        Shop("paver", TradeFamily.Building, 0.08, T, TradeNeed.Stone | TradeNeed.Market),
        Shop("welldigger", TradeFamily.Building, 0.06, V),

        Main("miner", TradeFamily.Mines, 1.60, H, TradeNeed.Mine),
        Main("orewasher", TradeFamily.Mines, 0.35, H, TradeNeed.Mine | TradeNeed.RunningWater),
        Shop("prospector", TradeFamily.Mines, 0.10, V, TradeNeed.Mine),
        Shop("smelter", TradeFamily.Mines, 0.60, V, TradeNeed.Mine | TradeNeed.Fuel),

        Of(Craft.Smith, TradeFamily.Metal),
        Shop("farrier", TradeFamily.Metal, 0.24, V, TradeNeed.Connected, "smith"),
        Shop("nailmaker", TradeFamily.Metal, 0.12, V, TradeNeed.None, "smith"),
        Shop("cutler", TradeFamily.Metal, 0.14, T, TradeNeed.None, "smith"),
        Shop("locksmith", TradeFamily.Metal, 0.12, T, TradeNeed.None, "smith"),
        Of(Craft.Armourer, TradeFamily.Metal),
        Shop("swordsmith", TradeFamily.Metal, 0.05, C, TradeNeed.None, "smith", "armourer"),
        Shop("mailmaker", TradeFamily.Metal, 0.05, C, TradeNeed.None, "armourer"),
        Shop("founder", TradeFamily.Metal, 0.12, T, TradeNeed.Ore | TradeNeed.Fuel),
        Shop("pewterer", TradeFamily.Metal, 0.09, T, TradeNeed.Ore | TradeNeed.Fuel | TradeNeed.Wealth),
        Of(Craft.Goldsmith, TradeFamily.Metal),
        Shop("moneyer", TradeFamily.Metal, 0.04, T, TradeNeed.Seat | TradeNeed.Connected, "goldsmith"),

        Of(Craft.Potter, TradeFamily.Fire),
        Shop("brickmaker", TradeFamily.Fire, 0.16, V, TradeNeed.Clay | TradeNeed.Fuel),
        Shop("tilemaker", TradeFamily.Fire, 0.14, T, TradeNeed.Clay | TradeNeed.Fuel),
        Of(Craft.Glassblower, TradeFamily.Fire),
        Shop("glazier", TradeFamily.Fire, 0.06, T, TradeNeed.None, "glassblower"),
        Shop("spectaclemaker", TradeFamily.Fire, 0.02, C, TradeNeed.None, "glassblower"),
        Shop("candlemaker", TradeFamily.Fire, 0.20, T, TradeNeed.Hides),
        Shop("soapmaker", TradeFamily.Fire, 0.08, T, TradeNeed.Hides | TradeNeed.Fuel),

        Shop("spinner", TradeFamily.Cloth, 0.50, H, TradeNeed.Wool),
        Of(Craft.Weaver, TradeFamily.Cloth),
        Shop("linenweaver", TradeFamily.Cloth, 0.20, V, TradeNeed.RunningWater | TradeNeed.Fields, "weaver"),
        Shop("fuller", TradeFamily.Cloth, 0.18, T, TradeNeed.RunningWater, "weaver"),
        Of(Craft.Dyer, TradeFamily.Cloth),
        Shop("tailor", TradeFamily.Cloth, 0.55, T, TradeNeed.Market),
        Shop("hatter", TradeFamily.Cloth, 0.12, T, TradeNeed.Wool),
        Shop("embroiderer", TradeFamily.Cloth, 0.07, T, TradeNeed.Wealth, "tailor"),
        Shop("tapestryweaver", TradeFamily.Cloth, 0.03, C, TradeNeed.Wealth, "weaver", "dyer"),
        Shop("ropemaker", TradeFamily.Cloth, 0.14, V, TradeNeed.Grain | TradeNeed.Connected),
        Shop("sailmaker", TradeFamily.Cloth, 0.09, T, TradeNeed.Seagoing, "weaver"),

        Of(Craft.Tanner, TradeFamily.Leather),
        Shop("shoemaker", TradeFamily.Leather, 0.60, V, TradeNeed.Hides),
        Shop("saddler", TradeFamily.Leather, 0.16, T, TradeNeed.Connected, "tanner"),
        Shop("beltmaker", TradeFamily.Leather, 0.10, T, TradeNeed.None, "tanner"),
        Shop("glover", TradeFamily.Leather, 0.10, T, TradeNeed.Hides),
        Shop("furrier", TradeFamily.Leather, 0.10, T, TradeNeed.Timber | TradeNeed.Wealth),
        Shop("parchmentmaker", TradeFamily.Leather, 0.05, T, TradeNeed.Library, "tanner"),

        Of(Craft.Miller, TradeFamily.Table),
        Of(Craft.Baker, TradeFamily.Table),
        Shop("pastrycook", TradeFamily.Table, 0.08, C, TradeNeed.None, "baker"),
        Shop("oilpresser", TradeFamily.Table, 0.09, V, TradeNeed.Grain),
        Shop("cheesemaker", TradeFamily.Table, 0.16, V, TradeNeed.Pasture),
        Shop("butcher", TradeFamily.Table, 0.45, T, TradeNeed.Hides),
        Shop("fishmonger", TradeFamily.Table, 0.16, T, TradeNeed.RunningWater),
        Shop("fishcurer", TradeFamily.Table, 0.45, H, TradeNeed.Fishery | TradeNeed.Curing),
        Of(Craft.Salter, TradeFamily.Table),
        Of(Craft.Brewer, TradeFamily.Table),
        Shop("cidermaker", TradeFamily.Table, 0.10, V, TradeNeed.Fields),
        Shop("vintner", TradeFamily.Table, 0.16, T, TradeNeed.Connected),
        Shop("distiller", TradeFamily.Table, 0.04, C, TradeNeed.None, "brewer"),
        Shop("cook", TradeFamily.Table, 0.16, T, TradeNeed.Market),
        Shop("taverner", TradeFamily.Table, 0.40, V),
        Shop("innkeeper", TradeFamily.Table, 0.22, V, TradeNeed.Connected),

        Shop("midwife", TradeFamily.Care, 0.18, H),
        Shop("herbalist", TradeFamily.Care, 0.12, V),
        Shop("bonesetter", TradeFamily.Care, 0.05, V),
        Shop("barber", TradeFamily.Care, 0.24, T),
        Shop("physician", TradeFamily.Care, 0.05, T, TradeNeed.Wealth),
        Of(Craft.Apothecary, TradeFamily.Care),
        Shop("bathkeeper", TradeFamily.Care, 0.10, T, TradeNeed.Fuel | TradeNeed.RunningWater),
        Shop("launderer", TradeFamily.Care, 0.24, T, TradeNeed.RunningWater),
        Shop("gravedigger", TradeFamily.Care, 0.05, V),

        Shop("scribe", TradeFamily.Letters, 0.16, T, TradeNeed.Market),
        Shop("notary", TradeFamily.Letters, 0.07, T, TradeNeed.Market | TradeNeed.Wealth),
        Shop("schoolmaster", TradeFamily.Letters, 0.07, T),
        Of(Craft.Bookbinder, TradeFamily.Letters),
        Shop("illuminator", TradeFamily.Letters, 0.04, T, TradeNeed.Library | TradeNeed.Wealth, "parchmentmaker"),
        Shop("mapmaker", TradeFamily.Letters, 0.02, C, TradeNeed.Library | TradeNeed.Connected),
        Shop("astronomer", TradeFamily.Letters, 0.02, C, TradeNeed.Library | TradeNeed.Wealth),

        Shop("merchant", TradeFamily.Roads, 0.45, T, TradeNeed.Connected),
        Shop("moneychanger", TradeFamily.Roads, 0.05, T, TradeNeed.Junction | TradeNeed.Wealth),
        Shop("pedlar", TradeFamily.Roads, 0.14, V, TradeNeed.Connected),
        Shop("carter", TradeFamily.Roads, 0.30, V, TradeNeed.Connected),
        Shop("muleteer", TradeFamily.Roads, 0.12, V, TradeNeed.Connected | TradeNeed.Stone),
        Shop("stablekeeper", TradeFamily.Roads, 0.12, T, TradeNeed.Connected),
        Shop("messenger", TradeFamily.Roads, 0.06, T, TradeNeed.Connected),
        Shop("porter", TradeFamily.Roads, 0.26, T, TradeNeed.Market),

        Main("fisher", TradeFamily.Water, 1.30, H, TradeNeed.Fishery),
        Land("riverfisher", TradeFamily.Water, 0.10, H, TradeNeed.RunningWater),
        Shop("netmaker", TradeFamily.Water, 0.20, V, TradeNeed.Fishery),
        Shop("boatbuilder", TradeFamily.Water, 0.12, V, TradeNeed.RunningWater | TradeNeed.Timber),
        Shop("boatman", TradeFamily.Water, 0.12, V, TradeNeed.RunningWater | TradeNeed.Connected),
        Shop("ferryman", TradeFamily.Water, 0.06, V, TradeNeed.RunningWater | TradeNeed.Connected),
        Of(Craft.Sailor, TradeFamily.Water),
        Of(Craft.Shipwright, TradeFamily.Water),
        Shop("docker", TradeFamily.Water, 0.26, T, TradeNeed.Seagoing),
        Shop("pilot", TradeFamily.Water, 0.04, T, TradeNeed.Seagoing),

        Shop("priest", TradeFamily.Civic, 0.16, V, TradeNeed.Priests),
        Shop("reeve", TradeFamily.Civic, 0.10, V),
        Shop("watchman", TradeFamily.Civic, 0.30, T),
        Shop("gatekeeper", TradeFamily.Civic, 0.07, V, TradeNeed.Walls),
        Shop("crier", TradeFamily.Civic, 0.03, T),
        Shop("clerk", TradeFamily.Civic, 0.10, T, TradeNeed.Market),
        Shop("judge", TradeFamily.Civic, 0.03, T),
        Shop("gaoler", TradeFamily.Civic, 0.03, T),
        Shop("tollkeeper", TradeFamily.Civic, 0.05, V, TradeNeed.Junction),
        Shop("musician", TradeFamily.Civic, 0.09, T),
    };

    private static TownTrade Land(
        string id, TradeFamily family, double weight, SettlementTier tier, TradeNeed needs = TradeNeed.None) =>
        new(id, family, weight, tier, needs, true, Craft.None, Array.Empty<string>());

    private static TownTrade Main(string id, TradeFamily family, double weight, SettlementTier tier, TradeNeed needs) =>
        Land(id, family, weight, tier, needs) with { Mainstay = true };

    private static TownTrade Shop(
        string id, TradeFamily family, double weight, SettlementTier tier,
        TradeNeed needs = TradeNeed.None, params string[] requires) =>
        new(id, family, weight, tier, needs, false, Craft.None, requires);

    private static TownTrade Of(Craft craft, TradeFamily family) =>
        new(craft.ToString().ToLowerInvariant(), family, 0.0, H, TradeNeed.None, false, craft,
            Crafts.Requires(craft).Select(needed => needed.ToString().ToLowerInvariant()).ToArray());

    /// <summary>The narrower trades a master of each craft could be keeping shop in.</summary>
    /// <remarks>
    /// Only where the record's own word stays true: a joiner is a carpenter, but a shoemaker is no tanner.
    /// </remarks>
    internal static IReadOnlyDictionary<Craft, string[]> Within { get; } = new Dictionary<Craft, string[]>
    {
        [Craft.Smith] = new[] { "farrier", "nailmaker", "cutler", "locksmith", "founder" },
        [Craft.Armourer] = new[] { "swordsmith", "mailmaker" },
        [Craft.Goldsmith] = new[] { "moneyer" },
        [Craft.Mason] = new[] { "stonecutter", "paver", "plasterer", "limeburner" },
        [Craft.Carpenter] = new[] { "joiner", "cabinetmaker", "turner", "sawyer", "bowyer", "millwright" },
        [Craft.Shipwright] = new[] { "boatbuilder" },
        [Craft.Sailor] = new[] { "pilot" },
        [Craft.Weaver] = new[] { "linenweaver", "fuller", "tapestryweaver" },
        [Craft.Tanner] = new[] { "furrier", "parchmentmaker" },
        [Craft.Potter] = new[] { "brickmaker", "tilemaker" },
        [Craft.CharcoalBurner] = new[] { "pitchburner" },
        [Craft.Glassblower] = new[] { "glazier", "spectaclemaker" },
        [Craft.Miller] = new[] { "oilpresser" },
        [Craft.Baker] = new[] { "pastrycook" },
        [Craft.Brewer] = new[] { "distiller", "cidermaker" },
        [Craft.Salter] = new[] { "fishcurer" },
        [Craft.Apothecary] = new[] { "herbalist" },
    };

    /// <summary>The table of a world whose author asked for nothing.</summary>
    internal static TradeTable Standard { get; } = new(All, Within, Array.Empty<string>());

    /// <summary>
    /// What somebody taking this craft in this town works at in particular, or null for the whole of it.
    /// </summary>
    /// <remarks>
    /// Settled once, in the town and the year the craft is taken, from a stream that belongs to nobody else.
    /// Nothing reads it, so the same people live the same lives.
    /// </remarks>
    internal static string? SpecialtyOf(WorldState world, Figure figure, Craft craft)
    {
        EntityId home = world.ResidenceOf(figure);
        TradeTable table = world.TradeTable;
        int[] within = table.Within(craft);
        if (within.Length == 0 || !world.Settlements.Contains(home)) return null;

        Settlement town = world.Settlements[home];
        Crafts.Supply supply = Crafts.SupplyAt(world, town);
        TradeNeed offers = Offers(world, town, supply);

        // The plain craft is worth what it is worth in a town, and so is each narrower one.
        var open = new List<(string? Trade, double Weight)> { (null, Math.Max(0.1, Crafts.Weight(craft, supply))) };
        foreach (int at in within) open.Add((table.All[at].Id, WeightOf(table, at, town.Tier, supply, offers)));

        return world.Root.Fork("craft-specialty", figure.Id.ToDiscriminator()).PickWeighted(open, one => one.Weight).Trade;
    }

    /// <summary>How many households or shops each trade of the world's table has here, zero for none.</summary>
    /// <param name="before">
    /// The last reading, if there is one. A trade already here keeps its place against a newcomer worth
    /// about as much, so a town does not trade its glover for a hatter and back every ten years.
    /// </param>
    internal static int[] At(
        WorldState world, Settlement town, IReadOnlyList<int>? before = null, RouteNeighbours? routes = null)
    {
        Crafts.Supply supply = Crafts.SupplyAt(world, town, routes);
        return Share(town.Tier, town.Population, supply, Offers(world, town, supply), before, world.TradeTable);
    }

    /// <summary>The same, of a town given as what it has.</summary>
    internal static int[] Share(
        SettlementTier tier, int population, Crafts.Supply supply, TradeNeed offers, IReadOnlyList<int>? before = null,
        TradeTable? table = null)
    {
        table ??= Standard;
        var counts = new int[table.All.Count];
        if (population <= 0) return counts;

        double households = population / Household;
        double shops = population * Crafts.WorkshopShare * (tier == SettlementTier.Hamlet ? 0.5 : 1.0);

        var weights = new double[counts.Length];
        bool known = false;
        for (int i = 0; i < weights.Length; i++)
        {
            weights[i] = WeightOf(table, i, tier, supply, offers);
            known |= weights[i] > 0.0 && table.All[i].Mainstay;
        }

        // Those who are down the mine are not at the plough, and nobody is counted twice.
        bool fishing = offers.HasFlag(TradeNeed.Fishery) && !offers.HasFlag(TradeNeed.Mine);
        double main = known ? Along(fishing ? OfTheSea : OfTheMine, population) / Household : 0.0;
        double land = Along(OfTheLand, population) / Household;
        if (known) land = Math.Min(land * (1.0 - (main / households)), households - main - shops);

        // What is less than this is somebody's second job: the ploughman who also cuts hay, the smith who
        // also makes nails. The bigger the town, the narrower a living can be.
        (double field, double shop) = tier switch
        {
            SettlementTier.Hamlet => (0.14, 0.9),
            SettlementTier.Village => (0.09, 1.0),
            SettlementTier.Town => (0.06, 0.9),
            _ => (0.03, 0.5),
        };

        if (known) Split(table, counts, weights, Math.Max(1, (int)main), Math.Max(1.0, main * field), Living.Mainstay, before);
        Split(table, counts, weights, Math.Max(1, (int)land), Math.Max(1.0, land * field), Living.Land, before);
        Split(table, counts, weights, Math.Max(1, (int)shops), shop, Living.Shop, before);
        return counts;
    }

    /// <summary>What a trade is counted among. Each has places of its own, and none takes from another.</summary>
    private enum Living
    {
        Mainstay,
        Land,
        Shop,
    }

    private static Living LivingOf(TownTrade trade) =>
        trade.Mainstay ? Living.Mainstay : trade.OnTheLand ? Living.Land : Living.Shop;

    /// <summary>Reads between two points in a straight line, and outside them keeps the part of the nearest.</summary>
    private static double Along((double People, double Living)[] points, double people)
    {
        if (people <= points[0].People) return people * points[0].Living / points[0].People;
        for (int i = 1; i < points.Length; i++)
        {
            (double from, double low) = points[i - 1];
            (double to, double high) = points[i];
            if (people <= to) return low + ((high - low) * (people - from) / (to - from));
        }

        return people * points[^1].Living / points[^1].People;
    }

    private static double WeightOf(TradeTable table, int at, SettlementTier tier, Crafts.Supply supply, TradeNeed offers)
    {
        if (table.Forbids(at)) return 0.0;

        TownTrade trade = table.All[at];
        if (trade.Craft != Craft.None) return Crafts.Weight(trade.Craft, supply);
        if (tier < trade.Tier || (offers & trade.Needs) != trade.Needs) return 0.0;

        foreach (int needed in table.Needed(at))
        {
            if (WeightOf(table, needed, tier, supply, offers) <= 0.0) return 0.0;
        }

        return trade.Weight;
    }

    /// <summary>Shares a whole number of places by weight, the largest remainders first.</summary>
    /// <param name="least">What a trade has to be due to be a living of its own here.</param>
    private static void Split(
        TradeTable table, int[] counts, double[] weights, int places, double least, Living living, IReadOnlyList<int>? before)
    {
        var own = new List<int>();
        double total = 0.0;
        for (int i = 0; i < weights.Length; i++)
        {
            if (LivingOf(table.All[i]) != living || weights[i] <= 0.0) continue;
            own.Add(i);
            total += weights[i];
        }

        if (own.Count == 0) return;

        // The smallest goes first, and what it was due goes to the others, which may be enough for them.
        // A recorded craft stays: somebody in the chronicle may be practising it here.
        foreach (int i in own.Where(at => table.All[at].Craft == Craft.None).OrderBy(at => weights[at]).ThenByDescending(at => at).ToList())
        {
            if (own.Count == 1) break;
            double due = places * weights[i] / total * (before is not null && before[i] > 0 ? 1.25 : 1.0);
            if (due >= least) break;
            own.Remove(i);
            total -= weights[i];
        }

        var claims = new List<(double Claim, int Trade)>(own.Count);
        int left = places;
        foreach (int i in own)
        {
            double due = places * weights[i] / total;
            counts[i] = (int)due;
            left -= counts[i];

            double claim = due - counts[i];
            if (counts[i] == 0)
            {
                if (table.All[i].Craft != Craft.None) claim += 1.0;
                else if (before is not null && before[i] > 0) claim += 0.25;
            }

            claims.Add((claim, i));
        }

        foreach ((_, int i) in claims.OrderByDescending(entry => entry.Claim).ThenBy(entry => entry.Trade).Take(left))
        {
            counts[i]++;
        }

        // Nobody bakes where nobody mills. A trade that got its place while the one it stands on did not
        // hands it over, and the last links are looked at first, so a whole chain settles in one pass.
        foreach (int i in own.OrderByDescending(at => Depth(table, at)).ThenBy(at => at))
        {
            if (counts[i] == 0) continue;
            foreach (int needed in table.Needed(i))
            {
                if (counts[needed] > 0) continue;
                if (weights[needed] <= 0.0 || LivingOf(table.All[needed]) != living) continue;
                int giver = own.OrderByDescending(at => counts[at]).ThenBy(at => at).First();
                if (counts[giver] == 1) giver = i;
                counts[giver]--;
                counts[needed]++;
                if (giver == i) break;
            }
        }
    }

    private static int Depth(TradeTable table, int at)
    {
        int deepest = 0;
        foreach (int needed in table.Needed(at)) deepest = Math.Max(deepest, 1 + Depth(table, needed));
        return deepest;
    }

    /// <summary>What this place offers a trade.</summary>
    internal static TradeNeed Offers(WorldState world, Settlement town, Crafts.Supply supply)
    {
        Region region = world.Regions[town.RegionId];
        SettlementSpecialization known = town.Specialization;
        TradeNeed offers = TradeNeed.None;

        void If(bool has, TradeNeed what)
        {
            if (has) offers |= what;
        }

        If(supply.Ore, TradeNeed.Ore);
        If(supply.Fuel != Crafts.Fuel.None, TradeNeed.Fuel | TradeNeed.Timber);
        If(supply.Stone, TradeNeed.Stone);
        If(supply.Timber, TradeNeed.Woods);
        If(supply.Wool, TradeNeed.Wool);
        If(supply.Hides, TradeNeed.Hides);
        If(supply.Grain, TradeNeed.Grain);
        If(Crafts.IsFarmGround(world, town), TradeNeed.Fields);
        If(known == SettlementSpecialization.Pastoral
            || region.Biome is Biome.Grassland or Biome.Steppe or Biome.Savanna or Biome.Alpine
            || (Crafts.IsFarmGround(world, town) && region.Rainfall > 0.30), TradeNeed.Pasture);
        If(supply.Clay, TradeNeed.Clay);
        If(supply.WaterPower, TradeNeed.RunningWater);
        If(region.IsCoastal, TradeNeed.Coast);
        If(supply.Seagoing, TradeNeed.Seagoing);
        If(known == SettlementSpecialization.Fishing, TradeNeed.Fishery);
        If(supply.SaltGround, TradeNeed.SaltGround);
        If(supply.SaltReaches || supply.WindDries, TradeNeed.Curing);
        If(supply.Wealth, TradeNeed.Wealth);
        If(supply.Connected, TradeNeed.Connected);
        If(supply.Junction, TradeNeed.Junction);
        If(supply.Market, TradeNeed.Market);
        If(supply.Sand, TradeNeed.Sand);
        If(supply.Library, TradeNeed.Library);
        If(known == SettlementSpecialization.Mining
            && world.History?.Forbids(town.CivilizationId, Peoples.Prohibition.Mine, world.Now.Year) != true, TradeNeed.Mine);
        If(region.Temperature is >= 10.0 and <= 20.0 && region.Rainfall is >= 0.25 and <= 0.65
            && region.Fertility >= 0.25, TradeNeed.Vines);
        If(town.IsFortified, TradeNeed.Walls);
        If(town.IsCapital, TradeNeed.Seat);
        If(!town.ReligionId.IsNone && world.Religions[town.ReligionId].HasPriests, TradeNeed.Priests);
        return offers;
    }
}
