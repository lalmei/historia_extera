using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Which trade a guildsman practises, and where it could be practised at all.
/// </summary>
/// <remarks>
/// <para><b>The place decides what is on offer; the household decides which of them is taken.</b>
/// Every craft here needs something real — ore and fuel, sheltered water, a wool hinterland, falling
/// water, a road — so the set a person can choose from is a fact about where they live, and a craft
/// whose input is absent is not offered rather than merely unlikely. That is the same discipline
/// <see cref="Systems.SpecializationSystem"/> applies when fishing scores impossible inland.</para>
///
/// <para><b>A guild pulls harder than a career does.</b> <see cref="Occupations.FamilyPull"/> is 0.70
/// on the choice of a career, which leaves a marshal's child likelier than average to serve without
/// making it certain. Apprenticeship inside a guild was not like that: the son of a smith in a
/// mining town was, in the ordinary case, a smith. <see cref="HouseholdPull"/> is therefore much
/// larger, and large enough that craft dynasties are legible across generations — which is the
/// point, because a craft nobody inherits is a label rather than a lineage.</para>
///
/// <para><b>Once, and for life.</b> A craft is taken at majority and kept, including through offices
/// and after death: a man who was a mason and then sat as guild master is still a mason, and the
/// record should be able to say so. Nothing here reassigns.</para>
///
/// <para>Forked on the figure's own id, so the year somebody comes of age cannot change what they
/// become and a later sibling cannot reshuffle an earlier one.</para>
/// </remarks>
public static class Crafts
{
    /// <summary>
    /// How hard a parent's craft pulls, at no independence.
    /// </summary>
    /// <remarks>
    /// Thirteen times <see cref="Occupations.FamilyPull"/>, and the size is measured rather than
    /// chosen: against base weights that top out below one, a pull of 2.1 had children of craftsmen
    /// taking the family trade 41% of the time across the five-seed panel and 6.0 took it to 55% —
    /// barely more than the local weights alone would give, and not a dynasty. A guild admitted its own members' sons on
    /// terms nobody else got, and the exceptions that remain are the right ones: the independent,
    /// and the ones whose home town cannot support the trade at all.
    /// </remarks>
    private const double HouseholdPull = 9.0;

    /// <summary>Geologic activity above which a region has building stone worth a mason.</summary>
    /// <remarks>
    /// Deliberately not <see cref="Specializations.OreThreshold"/>. Good building stone is not ore
    /// country — it is broken ground and hard rock, which is why this reads
    /// <see cref="Region.Ruggedness"/> first and geology second.
    ///
    /// <para>Low, and measured: at 0.30 with a height fallback of 800m, stone was reachable from 22
    /// settlements in 196 across the panel, and masons came out 0.4% of all guildsmen — a world
    /// whose walls and temples are built by almost nobody. Most inhabited country has usable
    /// building stone within reach of a cart; what it does not have is a <em>quarry</em>, which is
    /// a different question and belongs to the settlement's trade.</para>
    /// </remarks>
    private const double StoneRuggedness = 0.18;

    /// <summary>
    /// Rainfall at which a region that is not forest still grows timber worth working (#258).
    /// </summary>
    /// <remarks>
    /// The line <see cref="BiomeClassifier"/> draws between steppe and grassland in temperate
    /// country, so a wooded margin is exactly the country the classifier already calls wetter than
    /// steppe: parkland, hedgerow and copse, the wetter savanna, the carr of a marsh.
    /// </remarks>
    private const double TimberRainfall = 0.38;

    /// <summary>Mean annual temperature, in °C, above which a wooded margin grows timber (#258).</summary>
    /// <remarks>
    /// <para><see cref="Region.Temperature"/> is the region's mean in degrees Celsius, not a share
    /// of a range: worldgen averages the terrain samples, and the classifier draws its bands on the
    /// same scale (tundra below −2, taiga below 6). So this is "above freezing", and it is meant to
    /// be.</para>
    ///
    /// <para>Read only for the margins. Forest is timber however cold it is — the boreal towns
    /// built in nothing else — and the old rule, which asked this of forest too, is where the
    /// value did harm: it refused taiga at a mean of 0.2°C and below. Among the margins grassland
    /// (6–20°C) and savanna (20°C and over) are warm by definition, so the line falls only on a
    /// marsh between −2 and 0.2°C — a frozen bog grows nothing a carpenter can square — and no
    /// settlement in the five-seed panel stands in one. Moving it between 0 and 6 changes nothing
    /// measured.</para>
    /// </remarks>
    private const double TimberWarmth = 0.20;

    /// <summary>Live routes at which a settlement is a junction rather than a place on a road (#268).</summary>
    /// <remarks>
    /// Three, because two is a road passing through: a junction is where a way branches, which is
    /// where a cart that broke on any of them was brought to be mended.
    /// </remarks>
    private const int JunctionRoutes = 3;

    /// <summary>Fertility at which a region grows grain in quantity worth milling.</summary>
    private const double GrainFertility = 0.35;

    /// <summary>How far a craft will look for its material along a road or a river.</summary>
    /// <remarks>
    /// A route, not a radius. Metal, wool and hides travelled; the question a craft asks is not
    /// "what is under this town" but "what reaches it", and the trade-route graph is the engine's
    /// existing answer to that.
    /// </remarks>
    private const int SupplyHops = 1;

    /// <summary>Every craft, in a fixed order so weighted draws are reproducible.</summary>
    /// <remarks>
    /// Internal rather than private since <see cref="Guilds"/>: anything that has to walk the
    /// trades of a town walks them in this order or it is not reproducible, and a second list
    /// would be a second order to keep in step.
    /// </remarks>
    internal static readonly Craft[] All =
    {
        Craft.Smith,
        Craft.Armourer,
        Craft.Goldsmith,
        Craft.Mason,
        Craft.Carpenter,
        Craft.Shipwright,
        Craft.Sailor,
        Craft.Weaver,
        Craft.Dyer,
        Craft.Tanner,
        Craft.Potter,
        Craft.CharcoalBurner,
        Craft.Glassblower,
        Craft.Cooper,
        Craft.Wheelwright,
        Craft.Miller,
        Craft.Baker,
        Craft.Brewer,
        Craft.Salter,
        Craft.Bookbinder,
        Craft.Apothecary,
    };

    /// <summary>How the chronicle names the trade.</summary>
    public static string Phrase(Craft craft) => craft switch
    {
        Craft.Smith => "the forge",
        Craft.Armourer => "the armourer's trade",
        Craft.Goldsmith => "the goldsmith's trade",
        Craft.Mason => "the mason's trade",
        Craft.Carpenter => "carpentry",
        Craft.Shipwright => "the building of ships",
        Craft.Sailor => "the sea",
        Craft.Weaver => "the loom",
        Craft.Dyer => "the dyer's trade",
        Craft.Tanner => "the tannery",
        Craft.Potter => "the potter's wheel",
        Craft.CharcoalBurner => "the charcoal pits",
        Craft.Glassblower => "the glasshouse",
        Craft.Cooper => "the cooper's trade",
        Craft.Wheelwright => "the wheelwright's trade",
        Craft.Miller => "the mill",
        Craft.Baker => "the bakehouse",
        Craft.Brewer => "the brewhouse",
        Craft.Salter => "the salt pans",
        Craft.Bookbinder => "the binding of books",
        Craft.Apothecary => "the apothecary's trade",
        _ => "a craft",
    };

    /// <summary>The single word a list or a title uses.</summary>
    public static string Label(Craft craft) => craft switch
    {
        Craft.Smith => "smith",
        Craft.Armourer => "armourer",
        Craft.Goldsmith => "goldsmith",
        Craft.Mason => "mason",
        Craft.Carpenter => "carpenter",
        Craft.Shipwright => "shipwright",
        Craft.Sailor => "sailor",
        Craft.Weaver => "weaver",
        Craft.Dyer => "dyer",
        Craft.Tanner => "tanner",
        Craft.Potter => "potter",
        Craft.CharcoalBurner => "charcoal burner",
        Craft.Glassblower => "glassblower",
        Craft.Cooper => "cooper",
        Craft.Wheelwright => "wheelwright",
        Craft.Miller => "miller",
        Craft.Baker => "baker",
        Craft.Brewer => "brewer",
        Craft.Salter => "salter",
        Craft.Bookbinder => "bookbinder",
        Craft.Apothecary => "apothecary",
        _ => "guildsman",
    };

    /// <summary>The body of a town that practises this craft, as a title names it.</summary>
    /// <remarks>
    /// Capitalised and plural because this is half of a seat's name — "Alderman of the Weavers" —
    /// and the other half comes from <see cref="Entities.Culture.TitleFor"/>. A guild is named for
    /// its members rather than its product, which is why these are the tradesmen pluralised and
    /// not "the Cloth Guild": that is what the rolls said.
    /// </remarks>
    public static string Company(Craft craft) => craft switch
    {
        Craft.Smith => "Smiths",
        Craft.Armourer => "Armourers",
        Craft.Goldsmith => "Goldsmiths",
        Craft.Mason => "Masons",
        Craft.Carpenter => "Carpenters",
        Craft.Shipwright => "Shipwrights",
        Craft.Sailor => "Mariners",
        Craft.Weaver => "Weavers",
        Craft.Dyer => "Dyers",
        Craft.Tanner => "Tanners",
        Craft.Potter => "Potters",
        Craft.CharcoalBurner => "Colliers",
        Craft.Glassblower => "Glassblowers",
        Craft.Cooper => "Coopers",
        Craft.Wheelwright => "Wheelwrights",
        Craft.Miller => "Millers",
        Craft.Baker => "Bakers",
        Craft.Brewer => "Brewers",
        Craft.Salter => "Salters",
        Craft.Bookbinder => "Bookbinders",
        Craft.Apothecary => "Apothecaries",
        _ => "Guildsmen",
    };

    /// <summary>
    /// Gives this figure a craft if they are a guildsman, are old enough, and have none.
    /// </summary>
    /// <remarks>
    /// Called wherever somebody takes up <see cref="Occupation.Guild"/>. Silent for everyone else,
    /// and silent for a guildsman who already has a craft — including one who left the guild for an
    /// office and came back, because a trade is not unlearned.
    /// </remarks>
    public static void Ensure(WorldState world, Figure figure, int year)
    {
        if (figure.Occupation != Occupation.Guild) return;
        if (figure.Craft != Craft.None) return;

        EntityId home = world.ResidenceOf(figure);
        if (!world.Settlements.Contains(home)) return;

        Supply supply = SupplyAt(world, world.Settlements[home]);
        double[] weights = Weights(world, figure, supply);

        double total = 0.0;
        foreach (double weight in weights) total += weight;

        // A town that can support no craft at all leaves them a guildsman of no stated trade,
        // which is a better record than inventing an input the place does not have.
        if (total <= 0.0) return;

        IRng rng = world.Root.Fork("craft", figure.Id.ToDiscriminator());
        Craft chosen = rng.PickWeighted(All, craft => weights[IndexOf(craft)]);

        Take(world, figure, chosen, year);
    }

    /// <summary>
    /// The share of a town's people who head a workshop of some trade.
    /// </summary>
    /// <remarks>
    /// <para>Craft <em>households</em>, not craftsmen: a shop was a household, and the man the
    /// record would name is its head. A quarter or so of an urban population lived by a trade and a
    /// household ran to four or five people, which puts the heads at about a twentieth of the
    /// town — so a town of nine hundred holds some fifty workshops across all its trades, and the
    /// broadest single trade in it holds a few handfuls.</para>
    ///
    /// <para>Applied to villages as well, which overstates them slightly and is the right way to
    /// be wrong: the alternative is a tier threshold that makes the smallest place that can hold a
    /// trade hold none of it.</para>
    /// </remarks>
    internal const double WorkshopShare = 0.055;

    /// <summary>
    /// How many craftsmen of this trade the town's own population implies.
    /// </summary>
    /// <remarks>
    /// <para><b>The company is in the population number, not in the figure table.</b>
    /// <see cref="Levies"/> is built on that fact — recorded figures are a thin sample of the
    /// people in a world — and anything that asks how large a body of tradesmen is has to ask the
    /// town rather than count the names. A city with three weavers in the record holds hundreds,
    /// and a rule that read the three would say a city's loom trade was the size of a hamlet's.
    /// </para>
    ///
    /// <para>The same weights assignment draws on, normalised: a craft's share of a town's
    /// workshops is its weight against the weights of every other trade the place supports, which
    /// makes this the aggregate counterpart of the individual draw and keeps one table behind
    /// both. Zero where the town cannot support the trade at all, and at least one where it can —
    /// a place whose loom trade rounds to nothing still has a weaver in it if the gate says so.
    /// </para>
    /// </remarks>
    public static int Practitioners(WorldState world, Settlement settlement, Craft craft)
    {
        Supply supply = SupplyAt(world, settlement);

        double own = Weight(craft, supply);
        if (own <= 0.0) return 0;

        double total = 0.0;
        foreach (Craft other in All) total += Weight(other, supply);
        if (total <= 0.0) return 0;

        double workshops = settlement.Population * WorkshopShare * (own / total);

        return Math.Max(1, (int)workshops);
    }

    /// <summary>
    /// Whether this settlement can support this craft at all.
    /// </summary>
    /// <remarks>
    /// The one place that says what each craft needs. Read by assignment, and meant to be read by
    /// anything that later asks whether a town could hold a trade it does not yet hold.
    /// </remarks>
    public static bool Supports(WorldState world, Settlement settlement, Craft craft) =>
        Weight(craft, SupplyAt(world, settlement)) > 0.0;

    /// <summary>
    /// Whether the ground and the market would carry this craft, leaving aside whether anybody in
    /// the town knows it.
    /// </summary>
    /// <remarks>
    /// <para>The material half of a learned craft's two gates (#251). <see cref="Supports"/> asks
    /// both and is what assignment and the levy read; this asks only the first, and is what a
    /// carrier reads — a journeyman goldsmith looking for a town to work in, or a town deciding
    /// whether the goldsmith who just moved there could set up shop. A craft that could only ever
    /// travel to towns already practising it could never travel at all.</para>
    ///
    /// <para>Identical to <see cref="Supports"/> for every craft that is not learned.</para>
    /// </remarks>
    public static bool GroundAllows(WorldState world, Settlement settlement, Craft craft) =>
        Weight(craft, SupplyAt(world, settlement) with { Goldwork = true, Glasswork = true, Shipwork = true, Dyework = true, Physick = true, Bookwork = true }) > 0.0;

    /// <summary>
    /// Whether a craft has to be learned from somebody who knows it, rather than worked out by
    /// anyone with the materials (#251).
    /// </summary>
    /// <remarks>
    /// <para>The goldsmith (#256): refining, alloying, drawing and setting are taught, and a town
    /// can sit on gold for a century without anyone in it able to do them.</para>
    ///
    /// <para>The glassblower (#266), which is the craft #251 says to test the gate against: sand and
    /// fuel are nearly everywhere, so a material gate alone puts a glasshouse in every wealthy
    /// town, and glass of any quality was held by a handful of places at a time.</para>
    ///
    /// <para>The shipwright (#259): sheltered water and timber are common and a boat is anybody's,
    /// but a hull that would carry a cargo along a coast was built to a yard's knowledge, and a
    /// harbour town could wait a century for anyone who had it.</para>
    ///
    /// <para>The dyer (#262), the other candidate #251 names. Anyone with a pot and a plant could
    /// colour homespun; a colour that held, came out even across a bolt and was worth a court's
    /// money was a recipe — mordant, bath, heat and time — kept by a company and taught in its
    /// shops, which is why particular cities were rich for particular colours.</para>
    ///
    /// <para>The apothecary (#274): simples and spices reach any town on a road, but compounding
    /// them to a written receipt was taught from a book and a master, and the shop trade began in
    /// a few great towns and went out along the routes their spices came by.</para>
    ///
    /// <para>The bookbinder (#273): parchment is any tanner's, but sewing gatherings on cords and
    /// lacing them into boards was a house's practice, kept in the scriptoria and the temple
    /// workshops and taught there. A town could keep books for centuries and send away for every
    /// copy it ever made.</para>
    /// </remarks>
    public static bool IsLearned(Craft craft) =>
        craft is Craft.Goldsmith or Craft.Glassblower or Craft.Shipwright or Craft.Dyer or Craft.Apothecary or Craft.Bookbinder;

    /// <summary>
    /// Whether the town's own ground has what a learned craft is made from, before any road or
    /// market is asked about.
    /// </summary>
    /// <remarks>
    /// What a founding seat is asked before it is given a craft to hold (#266). At worldgen there
    /// are no roads and a new capital is not yet a town, so the market half of
    /// <see cref="GroundAllows"/> would refuse every root; the material half is the part that is
    /// already true. The goldsmith works carried metal and asks nothing of the ground, and nor does
    /// the apothecary, whose simples and spices are carried too (#274).
    /// </remarks>
    internal static bool MaterialAt(WorldState world, Settlement settlement, Craft craft)
    {
        if (craft == Craft.Goldsmith) return true;

        Supply supply = SupplyAt(world, settlement);
        return craft switch
        {
            Craft.Glassblower => supply.Sand && supply.Fuel != Fuel.None,

            // A founding seat has no roads yet, so its timber is its own woods (#259).
            Craft.Shipwright => supply.Shelter && supply.TimberInReach,

            // Running water and its own fleece (#262). The dyestuff is the half that arrives by
            // road, and a founding seat has none yet: it holds the knowing and waits for the cart.
            Craft.Dyer => supply.WaterPower && supply.Wool,

            // Parchment is the tanner's, on the town's own hides and water (#273). The house the
            // binder works for is not asked here: a founding seat has no temple yet, and the
            // holding waits for one before anyone in it binds a book.
            Craft.Bookbinder => Weight(Craft.Tanner, supply) > 0.0,
            _ => true,
        };
    }

    /// <summary>Whether a town has the custom a learned workshop lives on: the wealth gate alone.</summary>
    internal static bool HasMarket(WorldState world, Settlement settlement) =>
        SupplyAt(world, settlement).Wealth;

    /// <summary>The complete, inspectable pull on a first craft before its one random draw.</summary>
    internal static double[] Weights(WorldState world, Figure figure, Supply supply)
    {
        var weights = new double[All.Length];
        for (int i = 0; i < All.Length; i++) weights[i] = Weight(All[i], supply);

        double independence = figure.Disposition.Independence;
        PullToward(world, figure.MotherId, independence, weights);
        PullToward(world, figure.FatherId, independence, weights);

        return weights;
    }

    /// <summary>
    /// What a settlement can put in a craftsman's hands.
    /// </summary>
    /// <remarks>
    /// Read off the region grid, the settlement's own trade and the routes that reach it — no
    /// terrain sampling, because every field here already exists on <see cref="Region"/> or on the
    /// settlement itself.
    ///
    /// <para>Fields added after the first are given defaults, so a supply built by hand for a test
    /// names only what it is about; <see cref="SupplyAt"/> sets every one.</para>
    /// </remarks>
    internal readonly record struct Supply(
        SettlementTier Tier,
        bool IsCapital,
        bool Ore,
        Fuel Fuel,
        bool Stone,
        bool Timber,
        bool Wool,
        bool Hides,
        bool Grain,
        bool Clay,
        bool WaterPower,
        bool Shelter,
        bool Seagoing,
        bool SaltGround,
        bool Wealth,
        bool Connected,
        bool Goldwork,
        bool Sand,
        bool Glasswork,
        bool Shipwork,
        bool SaltReaches = false,
        bool Physick = false,
        bool Dyework = false,
        bool DyeReaches = false,
        bool Junction = false,
        bool Market = false,
        bool Bookwork = false,
        bool Library = false,
        bool WindDries = false)
    {
        /// <summary>Iron and fuel both reach the place: the gate every forge trade stands on.</summary>
        public bool Metal => Ore && Fuel != Fuel.None;

        /// <summary>
        /// Wooded country under the town or one route away: timber within reach of a yard (#259).
        /// </summary>
        /// <remarks>
        /// The same reading as <see cref="Fuel"/>, which is charcoal from those same woods. A hull's
        /// frames were cut where the oaks stood and floated or carted to the slip.
        /// </remarks>
        public bool TimberInReach => Fuel != Fuel.None;
    }

    /// <summary>Where a fire-using workshop's charcoal comes from (#265).</summary>
    internal enum Fuel
    {
        /// <summary>No wooded country here or one route away: nothing to burn.</summary>
        None = 0,

        /// <summary>Burnt in a wooded town one route away and carted in.</summary>
        Carried = 1,

        /// <summary>Burnt in the woods the town stands among.</summary>
        Local = 2,
    }

    internal static Supply SupplyAt(WorldState world, Settlement settlement, RouteNeighbours? routes = null)
    {
        Region region = world.Regions[settlement.RegionId];
        SettlementSpecialization trade = settlement.Specialization;

        bool ore = IsOreGround(world, settlement)
                   || Reaches(world, settlement, other => IsOreGround(world, other), routes);

        bool timber = HasTimber(world, region);

        // Salt is made where the ground allows and carried from there (#272): the town's own pans
        // or springs, or a salt town one route away. The pans stay put; the salt travels.
        bool saltGround = HasSaltGround(region);
        bool saltReaches = saltGround
                           || Reaches(world, settlement, other => HasSaltGround(world.Regions[other.RegionId]), routes);

        // The colliers' country: the town's own woods, or a wooded town one route away whose pits
        // can send sacks down the road (#254, #265). Charcoal is made where the trees are, and the
        // road decides who else gets it.
        Fuel fuel = timber
            ? Fuel.Local
            : Reaches(world, settlement, other => HasTimber(world, world.Regions[other.RegionId]), routes)
                ? Fuel.Carried
                : Fuel.None;

        bool pastoral = trade == SettlementSpecialization.Pastoral
                        || Reaches(world, settlement, SettlementSpecialization.Pastoral, routes);

        bool farming = trade == SettlementSpecialization.Farming
                       || region.Fertility >= GrainFertility
                       || Reaches(world, settlement, SettlementSpecialization.Farming, routes);

        int degree = routes?.From(settlement.Id).Count ?? TradeRoutes.Degree(world, settlement.Id);

        return new Supply(
            Tier: settlement.Tier,
            IsCapital: settlement.IsCapital,

            // Ore is worth nothing without fuel to work it, which is why the metal chain asks for
            // both and why an ore region with no wood and no road to any is not an ironworking
            // region. Either half may arrive by route (#254): iron travelled as bar and charcoal as
            // sacks, and asking for both under the same town left the smith in 145 settlements of
            // 247 across the panel — behind the weaver, the carpenter and the mason in a world
            // where the village forge was the one trade nearly every place had. Whether the fuel
            // is the town's own or carted in is kept, because it is what a forge's size turns on
            // (see Fired).
            Ore: ore,
            Fuel: fuel,
            Stone: HasStone(region),
            Timber: timber,

            // Not herding country alone. Sheep were kept on mixed farms everywhere, and flax grows
            // on wet ground — asking for a Pastoral settlement specialization meant wool existed in
            // 13 settlements out of 196 across the panel, which would make weaving a rarity in a
            // world where cloth was the largest thing anybody made.
            Wool: pastoral
                  || (farming && region.Rainfall > 0.30)
                  || region.Biome is Biome.Grassland or Biome.Steppe or Biome.Savanna
                  || (region.RiverAccess > 0.30 && region.Rainfall > 0.45),

            // Hides come off the same animals, so herding country supplies them outright and
            // farming country supplies them in the smaller quantity a village tannery works from.
            Hides: pastoral || farming,
            Grain: farming,

            // Clay follows still and slow water rather than the fall a mill wants.
            Clay: region.RiverAccess > 0.25 || region.Biome == Biome.Wetland,
            WaterPower: region.RiverAccess > 0.35 || region.HasRiver,
            Shelter: region.HarbourQuality > 0.35,
            // A coast with a sea passage that somebody's hulls sail (#260). Any route at all used
            // to do, so a fishing village on a cart road raised sailors for ships that never came;
            // the sea passage is what a sailor is hired onto, and the hulls are what sail it.
            Seagoing: (region.IsCoastal || region.HarbourQuality > 0.0)
                      && (routes?.Sails(settlement.Id) ?? TradeRoutes.Sails(world, settlement.Id)),

            SaltGround: saltGround,
            Wealth: settlement.IsCapital
                    || settlement.Tier == SettlementTier.City
                    || (settlement.Tier >= SettlementTier.Town && degree >= 2),
            Connected: degree > 0,

            // Knowing, not ground (#251): whether the town holds the learned craft. Every other
            // field here is what the place could work; this is whether anybody in it knows how.
            Goldwork: settlement.Holds(Craft.Goldsmith),

            // Glass sand is a shore's, a river's or a desert's, and so is the plant ash that
            // fluxes it — where most towns stand, which is the point: the material is not what
            // made glass rare (#266).
            Sand: region.IsCoastal || region.RiverAccess > 0.25 || region.Biome == Biome.Desert,
            Glasswork: settlement.Holds(Craft.Glassblower),

            // Knowing again (#259): building anything bigger than a boat was taught in a yard.
            Shipwork: settlement.Holds(Craft.Shipwright),
            SaltReaches: saltReaches,

            // Knowing (#274): compounding to a receipt was taught, not found in the market.
            Physick: settlement.Holds(Craft.Apothecary),

            // And again (#262): a colour that held was a dyers' company's recipe.
            Dyework: settlement.Holds(Craft.Dyer),

            // The dyestuff, which comes by road and only by road (#262). Woad, madder and weld were
            // field crops grown for sale in farming country and sent to the vats as balls and
            // bales; what a town's own garden gave was the local plant colours of homespun, which
            // nobody kept a treasury for. So the town's own fields do not count, and a road to
            // growing country does: close it, and the vats have nothing to put in them.
            DyeReaches: Reaches(world, settlement, other => IsFarmGround(world, other), routes),

            // Where roads meet (#268): three live routes or more, the same count Wealth reads.
            Junction: degree >= JunctionRoutes,

            // A market (#268): a town, or a place whose trade is trade at any size. A trading
            // village is where a district's carts come to, which is why its wheelwright is not a
            // question of how many people live there.
            Market: settlement.Tier >= SettlementTier.Town || trade == SettlementSpecialization.Trade,

            // Knowing (#273): sewing and boarding a codex was taught, like the yard's work.
            Bookwork: settlement.Holds(Craft.Bookbinder),

            // The house a binder works for (#273): a temple, church or monastery, or a town that
            // keeps books. Below a town there is no library to keep and no binder's gate to open,
            // and the walk of the world's books is skipped.
            Library: settlement.Tier >= SettlementTier.Town && KeepsBooksOrWorship(world, settlement),

            // A cold coast's own way to keep a catch: hung on racks in the sea wind, no salt
            // (the #272 follow-up). The ground's question, like salt's — see DriesInTheWind.
            WindDries: DriesInTheWind(region));
    }

    /// <summary>
    /// Whether a temple, church or monastery stands at this town, or the town keeps books (#273).
    /// </summary>
    /// <remarks>
    /// <para>A binder was attached to an institution that needed books made and mended: a
    /// temple's or a monastery's workshop, or a library's. Either is custom enough for a bindery,
    /// so either opens the gate.</para>
    ///
    /// <para>A monastery out in the town's region counts, as it does for
    /// <see cref="Tomes.HasScriptorium"/>: the scriptorium is the binder's house before it is
    /// anyone else's. A shrine or a sanctuary does not: neither keeps a book room. A library is a
    /// tome held here or a surviving copy kept here, the same books
    /// <see cref="Treasures.HoldingsOf"/> counts.</para>
    /// </remarks>
    internal static bool KeepsBooksOrWorship(WorldState world, Settlement settlement)
    {
        int now = world.Now.Year;
        foreach (HolySite site in world.HolySites)
        {
            if (site.FoundedYear > now) continue;

            bool here = site.SettlementId == settlement.Id;
            if (here && site.Kind is (HolySiteKind.Temple or HolySiteKind.Church or HolySiteKind.Monastery))
            {
                return true;
            }

            if (site.Kind == HolySiteKind.Monastery && site.SettlementId.IsNone && site.RegionId == settlement.RegionId)
            {
                return true;
            }
        }

        foreach (Artifact artifact in world.Artifacts)
        {
            if (artifact.TomeContents is not TomeContents contents) continue;
            if (artifact.IsExtant && artifact.HolderId == settlement.Id) return true;

            foreach (TomeCopy copy in contents.Copies)
            {
                if (copy.IsExtant && copy.SettlementId == settlement.Id) return true;
            }
        }

        return false;
    }

    /// <summary>Whether a settlement grows field crops in quantity: its trade, or its soil.</summary>
    /// <remarks>
    /// The same two readings <see cref="SupplyAt"/> gives a town's own grain, asked of a neighbour
    /// as the dyestuff's source (#262).
    /// </remarks>
    internal static bool IsFarmGround(WorldState world, Settlement settlement) =>
        settlement.Specialization == SettlementSpecialization.Farming
        || world.Regions[settlement.RegionId].Fertility >= GrainFertility;

    /// <summary>
    /// What a craft is worth in a place that can support it, and zero in one that cannot.
    /// </summary>
    /// <remarks>
    /// <para><b>These now have measurements behind them.</b> They were set as a shape — the trades
    /// a town has many of are worth more than the trades it has one of — with a note that they
    /// would want calibrating once assignment was running. This is that calibration, on the
    /// five-seed panel at a thousand years: 3,634 guildsmen with a craft, in a world where
    /// <see cref="SettlementSpecialization.Crafts"/> is reachable, which it was not when the shape
    /// was drawn.</para>
    ///
    /// <para><b>A craft's share is its weight times its exposure, and the two must be read
    /// together.</b> The gate decides how much of the world can practise a trade at all, and only
    /// then does the weight decide how much of that world does. Measured across 472 living
    /// settlements holding 848,566 people:</para>
    ///
    /// <list type="table">
    /// <item><description>weaver 15.6% of guildsmen, on 99.8% of people — the broadest gate in the
    /// table meeting the second-heaviest weight. Textiles being a world's largest single trade is
    /// both what the guild rolls say and what <see cref="Supply.Wool"/> was widened to allow;</description></item>
    /// <item><description>carpenter 9.9%, baker 9.1%, miller 7.8%, smith 7.5%, mason 7.2%, charcoal
    /// burner 6.6%, potter 6.1%, tanner 6.0% — the ordinary trades of a town, all on gates that
    /// reach two thirds of the world or better;</description></item>
    /// <item><description>goldsmith 2.3% and glassblower 0.7%, both on gates that reach four fifths
    /// of the world's people. They are rare because their weights are small, which is the intended
    /// reason: wealth admits a goldsmith, it does not make one common;</description></item>
    /// <item><description>salter 0.6% on 6.1% of people, and sailor 4.0% on 23.5% — rare because
    /// the ground is rare, not because the number is small. Salt in particular is meant to
    /// be a fact about geography rather than about guilds.</description></item>
    /// </list>
    ///
    /// <para><b>The one number this pass moved is the shipwright's</b>, from 0.20 to 0.55. Sheltered
    /// water and timber is the narrowest gate here — 13 settlements of 472 — and at 0.20 on top of
    /// that the trade came out five men in five thousand years of history, which is a costed craft
    /// that does not exist. A weight is what a trade is worth <em>in a place that has it</em>, and
    /// in a town built around a harbour shipbuilding is a principal trade rather than a curiosity;
    /// the old number said the opposite. It takes the trade from 5 men to 15, or 0.1% to 0.4%, and
    /// moves nothing else by more than a tenth of a point. The world-level share stays small,
    /// because it should: it is the gate that makes shipwrights rare, and the gate is right.</para>
    ///
    /// <para>Tier floors are part of the gate rather than a modifier. A village bakes at home and
    /// makes its own cloth; a baker or a dyer as a <em>recorded trade</em> needs a market to sell
    /// into, and admitting them below a town would fill villages with occupations that in life were
    /// somebody's second job.</para>
    /// </remarks>
    internal static double Weight(Craft craft, Supply s)
    {
        double own = Own(craft, s);
        if (own <= 0.0) return 0.0;

        foreach (Craft needed in Requires(craft))
        {
            if (Weight(needed, s) <= 0.0) return 0.0;
        }

        return own;
    }

    /// <summary>
    /// The crafts this craft cannot run without, in the same town (#253).
    /// </summary>
    /// <remarks>
    /// <para><b>Requirements compose.</b> A craft whose requirement cannot be held cannot be held
    /// either, and the rule is applied through <see cref="Weight"/>, so every reader of the gate —
    /// assignment, the levy, <see cref="Supports"/>, <see cref="Practitioners"/>,
    /// <see cref="Shortfall"/> — inherits it without a change. A chain reads as one: a craft that
    /// needs a craft that needs a third falls when the third does.</para>
    ///
    /// <para><b>The same town's supply, not the same town's men.</b> A requirement asks whether the
    /// place could hold the other trade, as <see cref="Specializations.RequiredCrafts"/> does, not
    /// whether a recorded figure practises it. A material that arrives by route instead belongs in
    /// <see cref="Supply"/>, as fuel and ore already do.</para>
    ///
    /// <para>Must stay acyclic: <c>CraftTests.RequirementsFormNoCycle</c> walks it.</para>
    /// </remarks>
    internal static Craft[] Requires(Craft craft) => craft switch
    {
        // A dyer works cloth, and the cloth is the town's own weavers' (#262). Dyeing in the
        // fleece was done too, but by the same towns, for the same looms.
        Craft.Dyer => DyerNeeds,

        // Worked timber (#258). The cask's staves, the slip's frames, the mill's wheel and gearing
        // are carpentry before they are anything else. The decision log for #258 has what each
        // row moved.
        Craft.Cooper => Carpentry,
        Craft.Shipwright => Carpentry,
        Craft.Miller => Carpentry,

        // A wheel is a carpenter's felloes and spokes inside a smith's tyre (#268): the one craft
        // that visibly needs two others.
        Craft.Wheelwright => CartWork,

        // Flour (#270). A baker bakes what a mill grinds, and buys it rather than grinding it: the
        // two were separate trades and separate companies wherever bread was sold by weight. Every
        // town with grain keeps a mill of some kind (see HorseMill), so in a world this falls with
        // the grain, or with the timber the mill's gearing is cut from (the miller's own row); it
        // is stated because it is the chain, not because it is the binding gate.
        Craft.Baker => Flour,

        // Malt and casks (#271). Malt was ground before it was mashed, at the same mill as the
        // corn and under the same lord's right to grind it; and ale that could not be put in a
        // barrel could not be sold beyond the brewhouse door. With the brewer's own grain, water
        // and fuel this is the conjunction the issue asks for: all four or no brewhouse.
        Craft.Brewer => MaltAndCasks,

        // Leather (#263) is the bookbinder's (#273) and would be the saddler's and the
        // cordwainer's, neither of which is a trade here. The armourer is left off on purpose:
        // the leathers that hold a harness together were a small, light, bought-in part, and a
        // requirement on them would take the forge's trade out of half the towns it stands in.
        // Parchment is leather by another finish: a binder's skins come off a tanner's frames
        // (#273). Whatever gate the tanner stands on, the binder stands on it too.
        Craft.Bookbinder => BinderNeeds,
        _ => Array.Empty<Craft>(),
    };

    private static readonly Craft[] DyerNeeds = { Craft.Weaver };
    private static readonly Craft[] Carpentry = { Craft.Carpenter };
    private static readonly Craft[] CartWork = { Craft.Carpenter, Craft.Smith };
    private static readonly Craft[] Flour = { Craft.Miller };
    private static readonly Craft[] MaltAndCasks = { Craft.Miller, Craft.Cooper };
    private static readonly Craft[] BinderNeeds = { Craft.Tanner };

    /// <summary>A craft's own weight, before anything it requires is asked about.</summary>
    private static double Own(Craft craft, Supply s) => craft switch
    {
        Craft.Smith => s.Ore ? Fired(1.00, s) : 0.0,
        Craft.Armourer => s.Ore && s.Tier >= SettlementTier.Town ? Fired(0.16, s) : 0.0,
        Craft.Goldsmith => s.Goldwork && s.Wealth && s.Tier >= SettlementTier.Town ? 0.14 : 0.0,
        Craft.Mason => s.Stone ? 0.62 : 0.0,
        Craft.Carpenter => s.Tier >= SettlementTier.Village ? Wooded(0.95, s) : 0.0,
        Craft.Shipwright => s.Shipwork && s.Shelter && s.TimberInReach && s.Tier >= SettlementTier.Town ? 0.55 : 0.0,
        Craft.Sailor => s.Seagoing ? 0.70 : 0.0,
        Craft.Weaver => s.Wool ? 0.90 : 0.0,
        // The knowing, the dyestuff by road, and running water to rinse in and carry the waste
        // downstream (#262); the wool is the weaver's, asked through Requires.
        Craft.Dyer => s.Dyework && s.DyeReaches && s.WaterPower && s.Tier >= SettlementTier.Town ? 0.24 : 0.0,
        // Hides, running water and oak bark for the liquor (#263): the second craft after the
        // shipwright that needs the forest, read as woods in reach because bark was stripped where
        // the oaks were felled and carted in by the load. A village's trade where hides are.
        //
        // Sited outside the walls and downstream of everyone, which the engine cannot yet say: a
        // settlement has no inside and no downstream. The water gate is the half of that it can
        // say — the pits drained into a river that carried the stink away — and the rest is in
        // the decision log for #263, for when a town has a plan.
        Craft.Tanner => s.Hides && s.WaterPower && s.TimberInReach ? 0.55 : 0.0,
        Craft.Potter => s.Clay ? Fired(0.75, s) : 0.0,
        Craft.CharcoalBurner => s.Timber ? 0.58 : 0.0,
        Craft.Glassblower => s.Glasswork && s.Sand && s.Wealth && s.Tier >= SettlementTier.Town ? Fired(0.10, s) : 0.0,
        Craft.Cooper => s.Timber && (s.Connected || s.Tier >= SettlementTier.Town) ? 0.50 : 0.0,
        // Timber and iron come through the chain (#268): see Requires. What is left is where carts
        // are made and mended — a crossroads, or a market.
        Craft.Wheelwright => s.Connected && (s.Junction || s.Market) ? 0.34 : 0.0,
        Craft.Miller => s.Grain ? Milled(0.80, s) : 0.0,
        // A town rather than a village, because a village bakes at home; and an oven wants fuel,
        // brushwood and faggots by the cartload, which a town with no woods on any road lacks (#270).
        Craft.Baker => s.Grain && s.Fuel != Fuel.None && s.Tier >= SettlementTier.Town ? 0.66 : 0.0,
        // Grain, good water — a river, not a well — and fuel for the copper, in a town; the casks
        // are the cooper's, through Requires (#271). Fuel is any that reaches the town, and the
        // cooper's own timber is what keeps the trade to wooded country in practice.
        //
        // Who brews is not weighted by sex, and neither is any trade: Occupations.Weights and
        // Weights read none, and a levied craftsman is drawn evenly. That is stated here because
        // brewing is where it would most matter — before it was a guild's, ale was the alewife's,
        // brewed for sale from her own hearth — and an even draw is closer to that record than
        // the default assumption of a man at the mash tun.
        Craft.Brewer => s.Grain && s.WaterPower && s.Fuel != Fuel.None && s.Tier >= SettlementTier.Town ? 0.40 : 0.0,
        Craft.Salter => s.SaltGround ? 0.30 : 0.0,
        Craft.Bookbinder => s.Bookwork && s.Library && s.Tier >= SettlementTier.Town && s.Wealth ? 0.12 : 0.0,
        // A learned craft (#274), and on the wealth gate the others stand on: spices were dear, a
        // shop lived on the custom of the few who could pay, and Practices takes a learned craft
        // away from a town a generation without that custom — a looser gate would raise apothecaries
        // where the rule then says nobody could keep a shop.
        Craft.Apothecary => s.Physick && s.Connected && s.Wealth && s.Tier >= SettlementTier.Town ? 0.18 : 0.0,
        _ => 0.0,
    };

    /// <summary>
    /// What a fire-using trade is worth where its fuel is carted in, against where it is burnt on
    /// the spot (#265).
    /// </summary>
    /// <remarks>
    /// <para><b>Fuel, not ore, decided where the furnaces stood.</b> Charcoal is bulky, crumbles in
    /// the cart, and was burnt where the wood grew for that reason: ore went to the forest more
    /// often than charcoal went to the ore. A forge on carted fuel was a forge, but a small one.
    /// </para>
    ///
    /// <para><b>Measured, because the gate alone had it backwards.</b> Before this, a weight was the
    /// same whichever way the fuel came, and an ore town with no woods of its own held nearly twice
    /// the smiths per head of an ore town in forest — about 12 to 6.5 per thousand across the
    /// five-seed panel at a thousand years — because the forest town also kept carpenters, colliers,
    /// potters and coopers, and the treeless one kept almost nothing else. Paying for the cart is
    /// what turns that round. A third and a bit puts the carted forge under the forest one without
    /// taking it out of the world; the decision log for #265 has the table.</para>
    ///
    /// <para>A requirement (#253) asks only whether the craft can be held, so a mining town on
    /// carted fuel is not dragged for it — what it lacks is its own colliers, and that is already
    /// on its list.</para>
    /// </remarks>
    internal const double CarriedFuel = 0.35;

    /// <summary>
    /// What a timber trade is worth where its wood is carted in, against where it is felled on the
    /// spot (#258).
    /// </summary>
    /// <remarks>
    /// <para><b>The same cart as the colliers', for the same reason.</b> A carpenter one route from
    /// the woods works what the road brings him — sawn boards, squared beams, a raft of trunks down
    /// the river — and a town on open ground had carpenters, but fewer. Without a price for the
    /// cart the treeless town comes out ahead, which is the trap #265 found for the forge: it keeps
    /// almost no other trade, so a craft's share of its workshops is larger than in the forest town
    /// that also keeps colliers, coopers and potters.</para>
    ///
    /// <para>Set equal to <see cref="CarriedFuel"/> rather than measured separately: the reach is
    /// the same route to the same woods, and the decision log for #258 has the carpenters per
    /// thousand it gives on either side.</para>
    /// </remarks>
    internal const double CarriedTimber = CarriedFuel;

    /// <summary>A timber trade's weight, given where its wood comes from (#258).</summary>
    private static double Wooded(double weight, Supply s) => s.Fuel switch
    {
        Fuel.Local => weight,
        Fuel.Carried => weight * CarriedTimber,
        _ => 0.0,
    };

    /// <summary>A fire-using trade's weight, given where its fuel comes from.</summary>
    private static double Fired(double weight, Supply s) => s.Fuel switch
    {
        Fuel.Local => weight,
        Fuel.Carried => weight * CarriedFuel,
        _ => 0.0,
    };

    /// <summary>
    /// What a mill is worth where it is turned by a horse rather than by falling water (#269).
    /// </summary>
    /// <remarks>
    /// <para><b>Grain is not food until it is ground, and every town that ate bread ground it.</b>
    /// The mill the record remembers is the water mill — the one piece of plant an ordinary village
    /// had, and the one its lord owned — and where the ground falls that is the mill there is. A
    /// town on a slow or a dry river still ground its corn, by a horse or an ass walking a gin: the
    /// Roman <em>pistor</em> kept one behind his ovens, and a town that could feed the animal could
    /// keep the mill. A village could not, and ground at home on a quern, which is a chore and not a
    /// trade.</para>
    ///
    /// <para><b>Measured, because water alone left cities breadless.</b> The baker needs flour from
    /// a mill in the same town (#270, through <see cref="Requires"/>). On water alone, 27 of the 129
    /// grain towns on the five-seed panel at three hundred years had no mill — among them a city of
    /// nearly thirteen thousand, and every town in seed 2, whose world has no falling water at all.
    /// Letting the flour come one route away saved only half of them. A horse mill is the honest
    /// answer and it is the historical one.</para>
    ///
    /// <para>About a third, as carted fuel is: a horse gin ground a fraction of what a wheel on a
    /// good fall did, so a town that has to keep one keeps fewer millers for its size. Wind is the
    /// power the issue names for later; a windmill wants open, flat, windy country, and nothing on
    /// <see cref="Region"/> says that yet.</para>
    /// </remarks>
    internal const double HorseMill = 0.35;

    /// <summary>A mill's weight, given what turns it.</summary>
    private static double Milled(double weight, Supply s) =>
        s.WaterPower ? weight
        : s.Tier >= SettlementTier.Town ? weight * HorseMill
        : 0.0;

    /// <summary>Whether a settlement of the given trade is one route away.</summary>
    private static bool Reaches(
        WorldState world, Settlement settlement, SettlementSpecialization trade, RouteNeighbours? routes) =>
        Reaches(world, settlement, other => other.Specialization == trade, routes);

    /// <summary>Whether a settlement one route away answers yes.</summary>
    /// <remarks>
    /// Walks the route table unless the caller surveyed it already — see <see cref="RouteNeighbours"/>.
    /// Either way the answer is the same, since it only asks whether any neighbour supplies.
    /// </remarks>
    private static bool Reaches(
        WorldState world, Settlement settlement, Func<Settlement, bool> supplies, RouteNeighbours? routes)
    {
        // One hop, deliberately. Two would make every connected town supply every material in the
        // world, which is the opposite of what a gate is for.
        _ = SupplyHops;

        if (routes is not null)
        {
            foreach (EntityId otherId in routes.From(settlement.Id))
            {
                if (!world.Settlements.Contains(otherId)) continue;
                if (supplies(world.Settlements[otherId])) return true;
            }

            return false;
        }

        foreach (TradeRoute route in TradeRoutes.From(world, settlement.Id))
        {
            EntityId otherId = route.Other(settlement.Id);
            if (!world.Settlements.Contains(otherId)) continue;
            if (supplies(world.Settlements[otherId])) return true;
        }

        return false;
    }

    /// <summary>
    /// The share of a settlement's required crafts its supply cannot hold, from 0 to 1 (#253).
    /// </summary>
    /// <remarks>
    /// Zero for a trade that requires nothing, and for one whose every craft the place could keep.
    /// See <see cref="Specializations.RequiredCrafts"/> for why the supply is the question.
    /// </remarks>
    public static double Shortfall(WorldState world, Settlement settlement, RouteNeighbours? routes = null) =>
        RequiredAvailability(world, settlement, routes).Shortfall;

    internal static CraftAvailability RequiredAvailability(
        WorldState world, Settlement settlement, RouteNeighbours? routes = null)
    {
        Craft[] required = Specializations.RequiredCrafts(settlement.Specialization);
        if (required.Length == 0) return new(required, 0);

        Supply supply = SupplyAt(world, settlement, routes);
        uint missing = 0;
        for (int i = 0; i < required.Length; i++)
        {
            if (!Serves(required[i], supply)) missing |= 1u << i;
        }

        return new(required, missing);
    }

    internal static double YieldFromCraftSupply(double shortfall) =>
        1.0 - Specializations.CraftShortfallPenalty * shortfall;

    /// <summary>
    /// Whether a trade in this town can count on this craft's work: held here, or for the one craft
    /// whose product a trade waits on from elsewhere, carried in (#272).
    /// </summary>
    /// <remarks>
    /// <para><b>Salt travels; the salter does not.</b> A fishing town's catch needs salt, not a
    /// salter, and salt was the one product nearly every place bought from somewhere else — pans and
    /// springs are rare, and the roads that carried salt are among the oldest anyone knows. So the
    /// salter on a trade's list is served where salt reaches the town (<see cref="Supply.SaltReaches"/>,
    /// its own ground or a salt town one route away), and every other craft only where the town
    /// could keep it, as #253 states.</para>
    ///
    /// <para><b>Or where the catch keeps without it.</b> What the trade waits on is a catch that
    /// keeps, and salt is one way to that. On a cold coast the wind is the other: stockfish hung on
    /// racks needed no salt at all (<see cref="Supply.WindDries"/>, read by
    /// <see cref="DriesInTheWind"/>). Fishing is the only trade with the salter on its list, so
    /// this asks nothing of anyone else.</para>
    ///
    /// <para>The salter's own gate is untouched: a salter is bound only on salt ground. This asks
    /// what a trade can count on, not who can be bound.</para>
    /// </remarks>
    internal static bool Serves(Craft craft, Supply s) =>
        craft == Craft.Salter ? s.SaltReaches || s.WindDries : Weight(craft, s) > 0.0;

    /// <summary>Whether iron comes out of the ground this settlement stands on.</summary>
    /// <remarks>
    /// The ground or the trade, and the trade separately because a mine camp can stand on a
    /// realm's errand rather than on the geology that <see cref="Specializations.OreThreshold"/>
    /// reads. Either is a place iron leaves by road — the route carries the metal because one of
    /// its ends produces it, which is all a route without cargo can say (#254).
    /// </remarks>
    private static bool IsOreGround(WorldState world, Settlement settlement) =>
        (settlement.Specialization == SettlementSpecialization.Mining
            || world.Regions[settlement.RegionId].OreRichness >= Specializations.OreThreshold)
        && world.Features.Mines?.WorkedOut(settlement.RegionId) != true;

    /// <summary>Mean temperature, in °C, at which a coast's sun works a salt pan (#272).</summary>
    /// <remarks>
    /// <see cref="Region.Temperature"/> is in degrees, and the pan gate used to read it as if it
    /// were a share: "above 0.6" admitted every dry coast that did not freeze, which put pans on
    /// coasts a degree above zero. Twelve is about the coolest coast whose summers evaporated a
    /// pan — the Atlantic salt marshes worked at it, the Mediterranean's at fifteen and more. It
    /// took the panel's pan towns at three hundred years from 23 to 13.
    /// </remarks>
    private const double PanWarmth = 12.0;

    /// <summary>
    /// Mean temperature, in °C, below which a coast dries its catch in the wind (the #272
    /// follow-up).
    /// </summary>
    /// <remarks>
    /// <para>The classifier's own boreal line: below six degrees a region is taiga, tundra or cold
    /// steppe, at six and above it is temperate (see <see cref="BiomeClassifier"/>). Stockfish was
    /// a boreal coast's — Lofoten and Finnmark, Iceland, the White Sea — at mean annual
    /// temperatures of about zero to five, where the spring drying season holds just above
    /// freezing: cold enough that flies and rot do not take the fish, windy enough that it dries
    /// before it would. At Bergen's seven or eight the same fish spoils on the rack, which is why
    /// Bergen sold stockfish and did not make it.</para>
    ///
    /// <para>On the five-seed panel the settled coasts leave a gap at this line: the nearest
    /// fishing towns on either side, at three hundred years or at a thousand, stand at 3.5 and
    /// 6.1 °C. So the line is not a knife-edge any town is balanced on; any value in that gap gives
    /// the same panel, and six is the one the classifier and the history both name.</para>
    ///
    /// <para>There is no floor. Below freezing the rack freeze-dries what the wind does not,
    /// which is how the Arctic kept fish too.</para>
    /// </remarks>
    private const double DryingCold = 6.0;

    /// <summary>
    /// Whether a catch landed on this region's coast keeps without salt: a cold, windy shore where
    /// fish dries on racks (the #272 follow-up).
    /// </summary>
    /// <remarks>
    /// A coast below <see cref="DryingCold"/>. The coast is the wind: <see cref="Region"/> carries
    /// none of its own, and the racks stood on open shore in the sea wind wherever stockfish was
    /// made, so asking for the coast is asking for the wind. Read by <see cref="Serves"/>, where it
    /// serves a fishing town's salter requirement as salt reaching the town would, and by
    /// <see cref="Systems.TradeRouteSystem.Salt"/>, where a fishing town that dries its catch
    /// pulls toward salt no harder than any other table.
    /// </remarks>
    internal static bool DriesInTheWind(Region region) =>
        region.IsCoastal && region.Temperature < DryingCold;

    /// <summary>Whether salt can be made on this region's ground: the salter's gate (#272).</summary>
    /// <remarks>
    /// Pans need a coast the sun works on, warm and dry; springs need the geology that carries
    /// brine, in country dry enough that it is not washed out. Most places have neither, which is
    /// the whole history of salt. Internal because the trade-route system reads it too: a salt town
    /// is a reason for a route to exist.
    /// </remarks>
    internal static bool HasSaltGround(Region region) =>
        (region.IsCoastal && region.Temperature > PanWarmth && region.Rainfall < 0.40)
        || (region.GeologicActivity > 0.55 && region.Rainfall < 0.35);

    /// <summary>Whether a region has timber now: it grows it, and nobody has felled the last of it.</summary>
    internal static bool HasTimber(WorldState world, Region region) =>
        HasTimber(region) && world.Features.Land?.Felled(region.Id) != true;

    /// <summary>Whether a region has building stone within reach of a cart. See <see cref="StoneRuggedness"/>.</summary>
    internal static bool HasStone(Region region) =>
        region.Ruggedness >= StoneRuggedness
        || region.GeologicActivity >= 0.35
        || region.MeanHeight > 500.0;

    /// <summary>Whether this settlement's own region grows wood worth working or burning.</summary>
    /// <remarks>
    /// <para><b>The timber rule (#258), and a decision that reads <see cref="Biome"/>.</b> Biome was
    /// written as presentation, and the land scores read fertility and the raw fields instead (see
    /// <see cref="BiomeClassifier"/>). Timber is the case that argues the other way: forest is a
    /// cover, not a number, and whether a region grows it is what the biome says. So this reads it,
    /// in three plain clauses, and everything that works or burns wood — the carpenter, the
    /// colliers and every fire trade through <see cref="Fuel"/> — stands on the answer.</para>
    ///
    /// <list type="number">
    /// <item><description><b>Forest is timber.</b> <see cref="Biome.TemperateForest"/>,
    /// <see cref="Biome.Taiga"/> and <see cref="Biome.TropicalForest"/>, whatever the rain and
    /// the cold. The rule this replaced asked forest for rain and warmth too, and so refused the
    /// drier, colder edge of the taiga — 6 of the 34 settlements standing in it across the five-seed
    /// panel at three centuries, in the country whose towns were built of nothing else.</description></item>
    /// <item><description><b>Above the tree line or on frozen ground there is none.</b>
    /// <see cref="Biome.Alpine"/>, <see cref="Biome.Glacier"/>, <see cref="Biome.Tundra"/>, and
    /// open water.</description></item>
    /// <item><description><b>Anywhere else, the rain and the warmth decide.</b>
    /// <see cref="TimberRainfall"/> and <see cref="TimberWarmth"/>: grassland always meets them,
    /// the wetter savanna and a warm marsh do, and steppe and desert never do by how the classifier
    /// draws them.</description></item>
    /// </list>
    /// </remarks>
    internal static bool HasTimber(Region region) => region.Biome switch
    {
        Biome.TemperateForest or Biome.Taiga or Biome.TropicalForest => true,
        Biome.Alpine or Biome.Glacier or Biome.Tundra or Biome.Ocean or Biome.Lake => false,
        _ => region.Rainfall >= TimberRainfall && region.Temperature > TimberWarmth,
    };

    private static void PullToward(
        WorldState world, EntityId parentId, double independence, double[] weights)
    {
        if (!world.Figures.Contains(parentId)) return;

        Craft parent = world.Figures[parentId].Craft;
        if (parent == Craft.None) return;

        // Only toward something the town can actually support. A smith's son in a place with no
        // metal is not a smith, however strong the pull — the gate is the fact, and the pull is a
        // preference among facts.
        int index = IndexOf(parent);
        if (weights[index] <= 0.0) return;

        weights[index] += (1.0 - independence) * HouseholdPull;
    }

    /// <summary>
    /// Sets a craft and writes the one record of it, entering its holder at the stated standing.
    /// </summary>
    /// <remarks>
    /// <para>Internal rather than private since <see cref="Levies"/>: a craftsman raised out of the
    /// population takes a trade exactly the way a guildsman coming of age does, and the chronicle
    /// should not be able to tell the two lines apart. One writer of
    /// <see cref="EventKind.CraftTaken"/>, so it cannot drift into two.</para>
    ///
    /// <para><b>The standing is a parameter because the two callers enter at different rungs.</b>
    /// Coming of age is an indenture; a levy is a man the record found already keeping a shop, and
    /// he has no term behind him to record. Passing it in rather than correcting it afterwards is
    /// what keeps his ladder one row rather than a binding and a mastery stamped in the same
    /// year — see <see cref="Grades"/>, which is where the exception is argued.</para>
    /// </remarks>
    internal static void Take(
        WorldState world,
        Figure figure,
        Craft craft,
        int year,
        CraftGrade grade = CraftGrade.Apprentice,
        string? claim = null)
    {
        figure.Craft = craft;
        if (craft == Craft.None || !figure.IsAlive) return;

        figure.CraftYear = year;
        figure.Specialty = TownTrades.SpecialtyOf(world, figure, craft);

        world.Chronicle.Record(
            year,
            EventKind.CraftTaken,
            figure.Id,
            location: world.ResidenceOf(figure),
            data: Chronicle.Data(("craft", Label(craft))),
            significance: Significance.Routine);

        // The standing they enter at, which for somebody coming of age is the indenture — what
        // entering a trade was. Here rather than in the yearly pass so that a craftsman is never a
        // man of a trade with no standing in it, not even for the rest of the year he took it.
        Grades.Enter(world, figure, grade, claim, year);
    }

    private static int IndexOf(Craft craft) => (int)craft - 1;
}
