using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>What sort of living thing it is. Explicit values: part of the export.</summary>
public enum WildKind
{
    Beast = 0,
    Bird = 1,
    Fish = 2,

    /// <summary>Snakes, frogs, shellfish, insects.</summary>
    Small = 3,
    Tree = 4,
    Plant = 5,
}

/// <summary>What people take from it.</summary>
public enum WildUse
{
    Meat = 0,

    /// <summary>What a net or a basket brings up.</summary>
    Catch = 1,
    Fruit = 2,
    Greens = 3,
    Fur = 4,
    Hide = 5,
    Feathers = 6,
    Fat = 7,
    Ivory = 8,
    Mounts = 9,
    Hunting = 10,
    Honey = 11,
    Timber = 12,
    Resin = 13,
    Fibre = 14,
    Dye = 15,
    Spice = 16,
    Medicine = 17,
    Thatch = 18,
    Fodder = 19,

    /// <summary>It shows where there is water, or holds some.</summary>
    Water = 20,
    Bark = 21,
}

public enum WildDanger
{
    /// <summary>It kills people.</summary>
    Attack = 0,
    Flocks = 1,
    Crops = 2,
    Stores = 3,

    /// <summary>Whoever or whatever eats it falls ill.</summary>
    Poison = 4,
    Bite = 5,
    Sting = 6,

    /// <summary>Fever comes where it is thick.</summary>
    Fever = 7,

    /// <summary>It dams streams and drowns fields.</summary>
    Flood = 8,
    Timber = 9,
}

/// <summary>When it is seen, gathered or feared.</summary>
public enum WildSeason
{
    Year = 0,
    Spring = 1,
    Summer = 2,
    Autumn = 3,
    Winter = 4,

    /// <summary>In countries without a winter.</summary>
    Rains = 5,
    Dry = 6,
}

/// <summary>Which part of a country a list of living things belongs to.</summary>
public enum WildGroundKind
{
    Land = 0,
    River = 1,
    Coast = 2,
    Heights = 3,
}

/// <param name="Name">The key of its name in the viewer's language files.</param>
/// <param name="Where">
/// A letter for each country it lives in. A capital means that it is always there. See <see cref="Wildlife.LetterOf"/>.
/// </param>
/// <param name="Coldest">The coldest warmth band it stands, from 0 (cold) to 3 (hot).</param>
public sealed record Species(
    string Name, WildKind Kind, string Where, int Coldest, int Warmest, WildUse? Use, WildDanger? Danger, WildSeason Season);

/// <summary>What lives and grows on one kind of ground in one part of the world.</summary>
public sealed record WildCountry(WildGroundKind Kind, int Band, IReadOnlyList<Species> Species);

/// <summary>
/// The beasts and plants of the world: ordinary species, placed by biome, warmth, height, rivers and coasts.
/// </summary>
/// <remarks>
/// <para>The land is cut into parts of some fifty regions, and each part draws its own lists from one catalogue.
/// So two far countries of one climate share what every such country has and differ in the rest, and neighbours
/// in one part are alike.</para>
///
/// <para>What <c>reclaim</c> says comes back to a biome, and the beasts of <see cref="Folklore"/>, are capitals in
/// the catalogue, so they are always there. Read off the finished world and nothing else reads it.</para>
/// </remarks>
internal sealed class Wildlife
{
    /// <summary>About how many regions share one draw.</summary>
    private const int PartSize = 48;

    /// <summary>Height and roughness from which a region has the wildlife of the heights as well.</summary>
    private const double High = 1000.0, Rough = 0.45;

    /// <summary>
    /// name kind where bands use danger season. Letters: i ice, t tundra, a taiga, f temperate forest, g grassland,
    /// s steppe, d desert, v savanna, j tropical forest, w wetland, h alpine; r river, k coast, m heights.
    /// </summary>
    private const string Table = """
        whiteBears Beast ITk 00 Fur Attack Winter
        foxes Beast ITDfgsa 03 Fur Flocks Year
        reindeer Beast Ta 01 Hide - Autumn
        muskOxen Beast ti 00 Meat Attack Winter
        lemmings Beast t 00 - Stores Spring
        seals Beast ki 01 Fat - Winter
        walruses Beast ki 00 Ivory Attack Summer
        whales Beast k 02 Fat - Autumn
        elk Beast A 01 Meat Attack Autumn
        wolves Beast TAFGSH 03 Fur Flocks Winter
        bears Beast AFm 02 Fur Attack Spring
        lynxes Beast afhm 02 Fur Flocks Winter
        beavers Beast afwr 02 Fur Flood Year
        martens Beast af 01 Fur - Winter
        wolverines Beast at 01 Fur Stores Winter
        hares Beast GStf 02 Meat Crops Autumn
        deer Beast FG 02 Meat Crops Autumn
        boars Beast FWg 02 Meat Crops Autumn
        badgers Beast fg 12 Fat - Autumn
        squirrels Beast fa 02 Fur - Winter
        wildCattle Beast fg 12 Hide Attack Year
        bison Beast gsf 02 Hide Attack Summer
        wildHorses Beast Sg 03 Mounts - Spring
        antelopes Beast SV 03 Meat - Year
        marmots Beast shm 02 Fat - Summer
        otters Beast Wrk 03 Fur - Winter
        wildGoats Beast Hm 03 Meat - Year
        chamois Beast hm 01 Hide - Summer
        snowLeopards Beast hm 01 Fur Flocks Winter
        jackals Beast sdv 23 - Flocks Year
        hyenas Beast Vd 23 - Flocks Year
        gazelles Beast Dv 13 Meat - Spring
        wildAsses Beast ds 13 Mounts - Year
        bigCats Beast VJ 23 Fur Attack Year
        elephants Beast vj 33 Ivory Crops Dry
        riverHorses Beast r 33 Ivory Attack Year
        crocodiles Beast rw 33 Hide Attack Year
        monkeys Beast Jv 23 - Crops Year
        apes Beast J 23 - - Year
        wildPigs Beast Jv 23 Meat Crops Rains
        tapirs Beast j 33 Meat - Year
        anteaters Beast vj 33 - - Year
        porcupines Beast vdg 23 Meat Crops Year
        wildBuffalo Beast wvj 33 Hide Attack Dry
        rats Beast gfwvj 13 - Stores Winter
        fruitBats Beast j 33 - Crops Rains
        geese Bird twkr 02 Meat Crops Autumn
        grouse Bird atfhm 02 Meat - Autumn
        ravens Bird tahi 01 - - Year
        eagles Bird Hskm 03 Hunting Flocks Year
        owls Bird afg 02 - - Winter
        cranes Bird wsg 02 Feathers Crops Spring
        herons Bird Wr 03 Feathers - Year
        ducks Bird rwk 03 Meat - Autumn
        swans Bird rw 01 Feathers - Winter
        storks Bird rgw 22 - - Spring
        partridges Bird gsf 12 Meat - Autumn
        bustards Bird sgd 13 Meat - Spring
        larks Bird gs 02 - - Spring
        falcons Bird sdkm 03 Hunting - Spring
        vultures Bird dvsm 23 - - Year
        crows Bird fga 02 - Crops Year
        woodpeckers Bird fa 02 - - Spring
        nightingales Bird f 22 - - Spring
        kingfishers Bird r 13 Feathers - Year
        gulls Bird k 02 - Stores Year
        puffins Bird k 01 Meat - Spring
        pelicans Bird kr 23 Feathers - Year
        flamingos Bird wk 23 Feathers - Dry
        parrots Bird j 33 Feathers Crops Year
        hornbills Bird jv 33 Feathers - Year
        ostriches Bird vd 23 Feathers - Dry
        guineaFowl Bird v 33 Meat - Year
        jungleFowl Bird j 33 Meat - Year
        sandgrouse Bird ds 23 Water - Year
        trout Fish r 02 Catch - Spring
        salmon Fish r 01 Catch - Autumn
        pike Fish Wr 02 Catch - Winter
        eels Fish Wrk 03 Catch - Autumn
        perch Fish r 03 Catch - Summer
        carp Fish rw 13 Catch - Summer
        sturgeon Fish r 12 Catch - Spring
        catfish Fish rw 23 Catch - Rains
        herring Fish k 01 Catch - Autumn
        cod Fish k 01 Catch - Winter
        mackerel Fish k 12 Catch - Summer
        sardines Fish k 23 Catch - Summer
        tunny Fish k 23 Catch - Spring
        flatfish Fish k 02 Catch - Winter
        mullet Fish k 23 Catch - Autumn
        sharks Fish k 23 Hide Attack Year
        oysters Small k 13 Catch - Winter
        mussels Small k 02 Catch Poison Summer
        crabs Small k 03 Catch - Summer
        cuttlefish Small k 23 Catch - Spring
        seaTurtles Small k 33 Meat - Rains
        jellyfish Small k 13 - Sting Summer
        crayfish Small r 12 Catch - Summer
        vipers Small fgsm 12 - Bite Summer
        snakes Small Dvjw 23 - Bite Year
        scorpions Small dv 23 - Sting Summer
        mosquitoes Small twjr 03 - Fever Summer
        horseflies Small tag 02 - Flocks Summer
        bees Small fgvjs 13 Honey Sting Summer
        wasps Small fg 12 - Sting Autumn
        locusts Small sdv 23 - Crops Summer
        ticks Small fga 12 - Fever Spring
        leeches Small wjr 13 Medicine - Summer
        termites Small vj 33 - Timber Year
        frogs Small wjr 13 - - Spring
        tortoises Small ds 23 - - Spring
        snails Small fg 22 Catch Crops Spring
        dwarfWillows Tree ti 00 Fodder - Summer
        pines Tree afmh 02 Resin - Year
        spruces Tree ahm 01 Timber - Year
        larches Tree atm 01 Timber - Year
        birches Tree aft 01 Bark - Spring
        firs Tree fam 02 Timber - Year
        oaks Tree f 12 Timber - Autumn
        beeches Tree f 12 Fodder - Autumn
        ashTrees Tree f 12 Timber - Year
        limeTrees Tree fg 12 Medicine - Summer
        alders Tree rw 02 Dye - Year
        willows Tree rwg 02 Medicine - Spring
        poplars Tree rs 12 Medicine - Spring
        hazels Tree fg 02 Fruit - Autumn
        hawthorns Tree gf 12 Fodder - Spring
        appleTrees Tree fg 12 Fruit - Autumn
        chestnuts Tree fm 22 Fruit - Autumn
        walnuts Tree fm 22 Fruit - Autumn
        yews Tree f 12 Timber Poison Year
        junipers Tree shmt 02 Medicine - Autumn
        oliveTrees Tree gsk 23 Fat - Autumn
        figTrees Tree gkds 23 Fruit - Summer
        acacias Tree vd 23 Resin - Dry
        tamarisks Tree dsk 13 - - Year
        datePalms Tree dr 23 Fruit - Autumn
        baobabs Tree v 33 Fruit - Dry
        butterTrees Tree v 33 Fat - Rains
        tamarinds Tree vj 33 Fruit - Dry
        ebonyTrees Tree j 33 Timber - Year
        ironwoods Tree j 23 Timber - Year
        oilPalms Tree jk 33 Fat - Year
        mangroves Tree kw 33 Bark - Year
        bamboos Tree jw 23 Timber - Rains
        bananas Tree j 33 Fruit - Year
        breadfruit Tree jk 33 Fruit - Rains
        camphorTrees Tree j 23 Medicine - Year
        cinnamonTrees Tree j 33 Spice - Rains
        rattans Plant j 33 Fibre - Year
        mosses Plant TIwah 01 Medicine - Summer
        lichens Plant ithm 01 Dye - Year
        cloudberries Plant ta 01 Fruit - Autumn
        bilberries Plant ahmf 01 Fruit - Summer
        cranberries Plant wa 01 Fruit - Autumn
        heather Plant thmk 02 Thatch - Summer
        cottonGrass Plant tw 01 Fibre - Summer
        angelica Plant tar 01 Medicine - Summer
        yarrow Plant gfsm 02 Medicine - Summer
        nettles Plant fgr 02 Greens - Spring
        chamomile Plant g 12 Medicine - Summer
        ribwort Plant grk 02 Medicine - Summer
        mint Plant rw 13 Medicine - Summer
        thyme Plant gskm 12 Medicine - Summer
        sage Plant sm 12 Medicine - Summer
        wormwood Plant sgd 13 Medicine - Summer
        wildGarlic Plant fr 12 Greens - Spring
        mushrooms Plant fa 02 Greens Poison Autumn
        brambles Plant fg 12 Fruit - Autumn
        foxgloves Plant f 12 - Poison Summer
        hemlock Plant rg 12 - Poison Summer
        monkshood Plant hm 02 - Poison Summer
        gentians Plant hm 01 Medicine - Summer
        madder Plant gs 22 Dye - Autumn
        woad Plant gf 12 Dye - Summer
        saffron Plant sg 22 Spice - Autumn
        wildFlax Plant gr 12 Fibre - Summer
        wildHemp Plant sg 12 Fibre - Autumn
        reeds Plant rw 03 Thatch - Winter
        liquorice Plant sr 23 Medicine - Autumn
        rhubarb Plant shm 02 Medicine - Spring
        featherGrass Plant s 13 Fodder - Summer
        tulips Plant s 12 - - Spring
        wildOnions Plant sg 13 Greens - Spring
        camelThorn Plant d 13 Fodder - Year
        aloes Plant dvk 33 Medicine - Dry
        bitterMelons Plant d 23 Water - Autumn
        capers Plant dk 23 Spice - Summer
        myrrhBushes Plant dv 33 Resin - Dry
        incenseTrees Plant dm 23 Resin - Dry
        saltbush Plant dks 13 Fodder - Year
        indigo Plant vj 33 Dye - Rains
        wildCotton Plant vr 23 Fibre - Dry
        ginger Plant j 33 Spice - Rains
        turmeric Plant j 33 Dye - Rains
        pepper Plant j 33 Spice - Dry
        wildYams Plant jv 33 Greens - Rains
        hibiscus Plant vj 33 Medicine - Rains
        elephantGrass Plant v 33 Thatch - Rains
        papyrus Plant rw 33 Fibre - Year
        waterLilies Plant w 13 Greens - Summer
        samphire Plant k 12 Greens - Summer
        seaweed Plant k 02 Fodder - Spring
        """;

    internal static readonly Species[] Catalogue = Read();

    /// <summary>Most of each kind on each ground, in the order of <see cref="WildKind"/>.</summary>
    private static readonly int[][] Most =
    {
        new[] { 6, 4, 0, 3, 4, 6 },
        new[] { 1, 2, 4, 1, 1, 2 },
        new[] { 1, 2, 4, 2, 1, 2 },
        new[] { 2, 1, 0, 0, 1, 2 },
    };

    private readonly List<int>?[] _of;

    private Wildlife(List<WildCountry> countries, List<int>?[] of)
    {
        Countries = countries;
        _of = of;
    }

    public IReadOnlyList<WildCountry> Countries { get; }

    /// <summary>The lists a region has, by their place in <see cref="Countries"/>. None for open water.</summary>
    public IReadOnlyList<int> Of(EntityId region) => _of[region.Index] ?? (IReadOnlyList<int>)Array.Empty<int>();

    /// <summary>Everything that lives in a region, each once.</summary>
    public List<Species> In(EntityId region)
    {
        var all = new List<Species>();
        foreach (int index in Of(region))
        {
            foreach (Species one in Countries[index].Species)
            {
                if (!all.Contains(one)) all.Add(one);
            }
        }

        return all;
    }

    /// <summary>0 cold, 1 cool, 2 mild, 3 hot.</summary>
    internal static int BandOf(Region region) => region.Temperature switch { < 2.0 => 0, < 11.0 => 1, < 20.0 => 2, _ => 3 };

    internal static bool IsHigh(Region region) => region.MeanHeight > High || region.Ruggedness > Rough;

    internal static char LetterOf(Biome biome) => biome switch
    {
        Biome.Glacier => 'i',
        Biome.Tundra => 't',
        Biome.Taiga => 'a',
        Biome.TemperateForest => 'f',
        Biome.Grassland => 'g',
        Biome.Steppe => 's',
        Biome.Desert => 'd',
        Biome.Savanna => 'v',
        Biome.TropicalForest => 'j',
        Biome.Wetland => 'w',
        Biome.Alpine => 'h',
        _ => '-',
    };

    internal static Wildlife Of(WorldState world)
    {
        int[] parts = PartsOf(world);
        var countries = new List<WildCountry>();
        var known = new DetMap<int, int>();
        var of = new List<int>?[world.Regions.Count];
        foreach (Region region in world.Regions)
        {
            if (!region.IsLand) continue;
            int part = parts[region.Id.Index], band = BandOf(region);
            var lists = new List<int> { List(WildGroundKind.Land, LetterOf(region.Biome), part, band) };
            if (region.HasRiver) lists.Add(List(WildGroundKind.River, 'r', part, band));
            if (region.IsCoastal) lists.Add(List(WildGroundKind.Coast, 'k', part, band));
            if (IsHigh(region) && region.Biome is not (Biome.Alpine or Biome.Glacier)) lists.Add(List(WildGroundKind.Heights, 'm', part, band));
            of[region.Id.Index] = lists;
        }

        return new Wildlife(countries, of);

        int List(WildGroundKind kind, char letter, int part, int band)
        {
            int key = (((part * 128) + letter) * 4) + band;
            if (known.TryGetValue(key, out int index)) return index;
            known[key] = countries.Count;
            countries.Add(new WildCountry(kind, band, Draw(world.Root.Fork("wildlife", key), Most[(int)kind], letter, band)));
            return countries.Count - 1;
        }
    }

    private static List<Species> Draw(IRng rng, int[] most, char letter, int band)
    {
        var drawn = new List<Species>();
        for (int kind = 0; kind < most.Length; kind++)
        {
            var may = new List<Species>();
            int room = most[kind];
            foreach (Species one in Catalogue)
            {
                if ((int)one.Kind != kind) continue;
                if (one.Where.Contains(char.ToUpperInvariant(letter), StringComparison.Ordinal))
                {
                    drawn.Add(one);
                    room--;
                }
                else if (one.Where.Contains(letter, StringComparison.Ordinal) && one.Coldest <= band && band <= one.Warmest) may.Add(one);
            }

            IRng of = rng.Fork("kind", kind);
            for (; room > 0 && may.Count > 0; room--)
            {
                int at = of.NextInt(may.Count);
                drawn.Add(may[at]);
                may.RemoveAt(at);
            }
        }

        return drawn;
    }

    /// <summary>Cuts each land into parts of <see cref="PartSize"/> regions that lie together. A small island is one part.</summary>
    private static int[] PartsOf(WorldState world)
    {
        var part = new int[world.Regions.Count];
        Array.Fill(part, -1);
        int parts = 0;
        var queue = new Queue<Region>();
        foreach (Region first in world.Regions)
        {
            if (!first.IsLand || part[first.Id.Index] >= 0) continue;
            int size = 1;
            part[first.Id.Index] = parts;
            queue.Clear();
            queue.Enqueue(first);
            while (queue.Count > 0)
            {
                foreach (EntityId id in queue.Dequeue().AdjacentRegions)
                {
                    Region next = world.Regions[id];
                    if (size >= PartSize || !next.IsLand || part[id.Index] >= 0) continue;
                    part[id.Index] = parts;
                    size++;
                    queue.Enqueue(next);
                }
            }

            parts++;
        }

        return part;
    }

    private static Species[] Read()
    {
        var all = new List<Species>();
        foreach (string line in Table.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string[] cells = line.Split(' ');
            all.Add(new Species(
                cells[0], Enum.Parse<WildKind>(cells[1]), cells[2], cells[3][0] - '0', cells[3][1] - '0',
                cells[4] == "-" ? null : Enum.Parse<WildUse>(cells[4]),
                cells[5] == "-" ? null : Enum.Parse<WildDanger>(cells[5]),
                Enum.Parse<WildSeason>(cells[6])));
        }

        return all.ToArray();
    }
}
