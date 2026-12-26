using System.Text.Json;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Terrain;

namespace HistoryEngine.World;

/// <summary>Immutable, versioned census from the Orogen Stone Age simulation.</summary>
public sealed class StoneAgeCensus
{
    // Also checked against the packet so a reordered proficiency vector cannot silently change meaning.
    private static readonly string[] Skills = {
        "foraging", "toolmaking", "fire", "tracking", "cordage", "hunting", "shelter",
        "hides", "fishing", "herbalism", "preservation", "sewing", "nets", "watercraft", "navigation",
    };

    private static readonly GovernmentForm[] CivicForms =
    {
        GovernmentForm.Monarchy, GovernmentForm.Theocracy, GovernmentForm.Oligarchy, GovernmentForm.Republic,
    };

    internal sealed record Community(
        int Region, double X, double Y, int People, int Culture, int Minority, double Share,
        double Land, double Water, double Crops, JsonElement Skills, string? Stage)
    {
        public double Fishing => Skills[8].GetDouble();
        public double Herbalism => Skills[9].GetDouble();
        public double Preservation => Skills[10].GetDouble();
        public double Watercraft => Skills[13].GetDouble();
    }

    /// <summary>The most city-states a written history opens with.</summary>
    internal const int MaxCityStates = 6;

    // Retain full precision, including extinct branches, minor traditions and domestication sources.
    public JsonElement Snapshot { get; }
    internal ulong Digest { get; }
    internal int Realms { get; }
    private readonly List<string?> _names = new();
    private readonly List<Community> _communities = new();

    private static void Require(bool valid)
    {
        if (!valid) throw new InvalidDataException("Invalid or inconsistent Stone Age census.");
    }

    public StoneAgeCensus(string json)
    {
        Require(json.Length <= 16 * 1024 * 1024);
        Snapshot = JsonSerializer.Deserialize<JsonElement>(json);
        Digest = Hash.OfString(Snapshot.GetRawText());
        int year = Snapshot.GetProperty("year").GetInt32();
        Require(Snapshot.GetProperty("version").GetInt32() == 1 &&
                year is >= 0 and <= 100000 && year % 1000 == 0 &&
                Snapshot.GetProperty("skillNames").EnumerateArray().Select(s => s.GetString()).SequenceEqual(Skills));
        static bool Unit(double x) => x is >= 0 and <= 1;
        static bool Vector(JsonElement values, int n) =>
            values.GetArrayLength() == n && values.EnumerateArray().All(v => Unit(v.GetDouble()));
        bool Date(int n) => n >= 0 && n <= year && n % 100 == 0;
        static bool Region(int i) => i is >= 0 and < 8192;
        var born = new List<int>();
        foreach (JsonElement c in Snapshot.GetProperty("cultures").EnumerateArray())
        {
            int id = c.GetProperty("id").GetInt32();
            int birth = c.GetProperty("year").GetInt32();
            JsonElement parent = c.GetProperty("parent");
            Require(id == born.Count && Date(birth) && Region(c.GetProperty("region").GetInt32()) &&
                    Vector(c.GetProperty("founding"), Skills.Length) &&
                    (uint)c.GetProperty("specialty").GetInt32() < Skills.Length &&
                    // A people may have begun in several homelands, all of them at the outset.
                    (parent.ValueKind == JsonValueKind.Null ? birth == 0 :
                        (uint)parent.GetInt32() < id && born[parent.GetInt32()] <= birth));
            born.Add(birth);
            // A people keeps its own name into the record. Older censuses have none.
            string? name = c.TryGetProperty("name", out JsonElement own) ? own.GetString() : null;
            Require(name is null || name.Length is >= 2 and <= 16 && name.All(char.IsAsciiLetter));
            _names.Add(name is null || _names.Contains(name) ? null : name);
        }

        var origins = new List<int>();
        foreach (JsonElement crop in Snapshot.GetProperty("origins").EnumerateArray())
        {
            int when = crop.GetProperty("year").GetInt32();
            int culture = crop.GetProperty("culture").GetInt32();
            Require(Date(when) && Region(crop.GetProperty("region").GetInt32()) &&
                    (uint)culture < born.Count && born[culture] <= when);
            origins.Add(when);
        }

        var sites = new HashSet<(double, double)>();
        int last = -1;
        foreach (JsonElement c in Snapshot.GetProperty("communities").EnumerateArray())
        {
            int Int(string key) => c.GetProperty(key).GetInt32();
            double Number(string key) => c.GetProperty(key).GetDouble();
            int region = Int("region"), culture = Int("culture"), minority = Int("minority");
            double x = Number("x"), y = Number("y"), share = Number("share");
            JsonElement skills = c.GetProperty("skills");
            Require(Region(region) && region > last && sites.Add((x, y)) &&
                    Unit(x) && Unit(y) && x * 128 % 1 == 0.5 && y * 64 % 1 == 0.5 &&
                    Date(Int("settled")) && Int("people") > 0 &&
                    (uint)culture < born.Count && (uint)minority < born.Count &&
                    share is >= 0 and <= 0.5 && (share == 0 || minority != culture) &&
                    Vector(skills, Skills.Length) &&
                    (!c.TryGetProperty("traits", out JsonElement traits) || Vector(traits, 4) || Vector(traits, 8)));
            last = region;
            string? stage = null;
            if (c.TryGetProperty("farm", out JsonElement farm))
            {
                stage = farm.GetProperty("stage").GetString();
                Require(stage is "gathering" or "management" or "cultivation" or "domestication" or "farming" &&
                        Unit(farm.GetProperty("knowledge").GetDouble()) &&
                        Unit(farm.GetProperty("selection").GetDouble()) &&
                        Unit(farm.GetProperty("effort").GetDouble()));
                if (stage is "cultivation" or "domestication" or "farming")
                {
                    int origin = farm.GetProperty("origin").GetInt32(), since = farm.GetProperty("since").GetInt32();
                    Require((uint)origin < origins.Count && Date(since) && since >= origins[origin] &&
                            (!farm.TryGetProperty("from", out JsonElement from) || Region(from.GetInt32())));
                }
            }

            double land = Number("land"), water = Number("water"), crops = Number("crops");
            Require(land >= 0 && water >= 0 && crops >= 0 && land + water + crops < int.MaxValue &&
                    (crops == 0 || stage is "cultivation" or "domestication" or "farming"));
            _communities.Add(new Community(region, x, y, Int("people"), culture, minority, share,
                land, water, crops, skills, stage));
        }

        Require(_communities.Count > 0 && _communities.Sum(c => (long)c.People) <= int.MaxValue);
        Realms = Math.Min(MaxCityStates, Candidates().Count);
    }

    /// <summary>
    /// The communities that could be city-states, most populous first.
    /// </summary>
    /// <remarks>
    /// A city lives on its fields, so only farmers count. A reader may start the record before
    /// anyone farms; the largest communities then have to do.
    /// </remarks>
    private List<Community> Candidates()
    {
        List<Community> farmers = _communities.Where(c => c.Stage == "farming").ToList();
        return (farmers.Count > 0 ? farmers : _communities)
            .OrderByDescending(c => c.People).ThenBy(c => c.Region).ToList();
    }

    internal void Validate(WorldConfig config)
    {
        Require(Snapshot.GetProperty("seed").GetUInt64() == config.Seed &&
                Snapshot.GetProperty("eastWestPeriodic").GetBoolean() == config.EastWestPeriodic &&
                config.WorldSize % 128 == 0 && config.RegionSize == config.WorldSize / 128 &&
                config.StartYear == 0 && config.InitialCivilizations == Realms);
    }

    /// <summary>
    /// Opens the record on a few independent city-states. Everybody else stays in
    /// <see cref="Snapshot"/>: too few, or still too mobile, to be written about, and living on land
    /// that no realm holds.
    /// </summary>
    internal void Populate(WorldState world)
    {
        TerrainBounds bounds = world.Config.Bounds;
        List<Community> cities = WorldBuilder.Spread(world, Candidates(), Realms,
            c => new Point2(bounds.MinX + (int)(c.X * bounds.Width), bounds.MinZ + (int)(c.Y * bounds.Height)));

        var cultures = new Dictionary<int, Culture>();
        var active = cities.Select(c => c.Culture)
            .Concat(cities.Where(c => c.Share > 0).Select(c => c.Minority));
        foreach (int lineage in active.Distinct().OrderBy(i => i))
        {
            // A farming city needs a government beyond a chief. Which one, the Stone Age cannot say.
            bool civic = cities.Any(c => c.Culture == lineage && c.Stage == "farming");
            GovernmentForm government = civic
                ? CivicForms[world.Root.Fork("prehistory.government", lineage).NextInt(CivicForms.Length)]
                : GovernmentForm.Chiefdom;
            EntityId id = world.Cultures.NextId;
            // The Stone Age has local technologies but no political dispositions or dynasties.
            var culture = new Culture(id, _names[lineage] ?? world.Names.ForCulture(id), world.Names.LanguageSeedFor(id),
                new CultureValues(.5, .5, .5, .5, .5, .5), government) { Lineage = lineage };
            cultures.Add(lineage, culture);
            world.Cultures.Add(culture);
        }

        // One realm to a city, even where two cities share a people.
        foreach (Community c in cities)
        {
            Culture culture = cultures[c.Culture];
            EntityId id = world.Civilizations.NextId;
            var realm = new Civilization(id, culture.Id, world.Names.ForCivilization(id, culture), 0)
            {
                EffectiveValues = culture.Values,
                BaseValues = culture.Values,
                Population = c.People,
                PeakPopulation = c.People,
            };
            world.Civilizations.Add(realm);
            Settlement town = Settle(world, realm, culture, c);
            town.IsCapital = true;
            realm.CapitalId = town.Id;
            world.Chronicle.Record(0, EventKind.CivilizationFounded, id, location: town.Id);

            IRng rng = world.Root.Fork("prehistory.dynasty", c.Region);
            Figure ruler = Houses.FoundDynasty(world, realm, culture, 0, rng);
            Houses.Enthrone(world, realm, culture, ruler, 0, "at the beginning of the record");
        }
    }

    private static Settlement Settle(WorldState world, Civilization realm, Culture culture, Community c)
    {
        TerrainBounds bounds = world.Config.Bounds;
        int x = (int)(c.X * bounds.Width), z = (int)(c.Y * bounds.Height);
        int step = world.Config.RegionSize;
        Region region = world.Regions[z / step * 128 + x / step];
        Require(region.Owner.IsNone);
        var at = new Point2(bounds.MinX + x, bounds.MinZ + z);
        TerrainSample sample = world.Terrain.SampleExact(at.X, at.Z);
        // Small islands may be absent from the coarse majority mask. The source raster
        // already tested the occupied cell centre for dry land.
        if (!region.IsLand || region.Biome is Biome.Ocean or Biome.Lake)
        {
            region.IsLand = true;
            region.Biome = BiomeClassifier.Classify(sample with { Water = WaterKind.None, Height = Math.Max(0, sample.Height) });
        }
        var site = new SiteChoice(at, SiteSelection.Characterise(at, sample,
            world.Terrain.Hydrology, world.Terrain.Landform, FoundingNeed.Land));
        Settlement town = WorldBuilder.FoundSettlement(world, realm, culture, region, site, 0, c.People,
            world.Root.Fork("prehistory.town", c.Region));
        town.Inherited = c;
        region.Owner = realm.Id;
        realm.TerritoryRegionIds.Add(region.Id);
        world.Chronicle.Record(0, EventKind.RegionClaimed, region.Id, obj: realm.Id, significance: Significance.Routine);

        Practices.Inherit(world, town);
        if (c.Stage == "farming") town.Specialization = SettlementSpecialization.Farming;
        else if (c.Fishing >= .28 && c.Water > c.Land + c.Crops) town.Specialization = SettlementSpecialization.Fishing;
        if (town.Specialization != SettlementSpecialization.None)
        {
            town.SpecializedYear = 0;
            world.Chronicle.Record(0, EventKind.SettlementSpecialized, town.Id, obj: realm.Id, location: region.Id,
                data: Chronicle.Data(("trade", Specializations.Label(town.Specialization))));
        }
        return town;
    }
}
