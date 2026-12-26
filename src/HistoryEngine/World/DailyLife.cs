using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Serialization;

namespace HistoryEngine.World;

/// <summary>What fills a stomach in one place. Explicit values: part of the export.</summary>
public enum Crop
{
    /// <summary>Nothing worth sowing ripens there. People live on their herds, their nets and the hunt.</summary>
    None = 0,
    Rye = 1,
    Barley = 2,
    Oats = 3,
    Wheat = 4,
    Spelt = 5,
    Buckwheat = 6,
    Millet = 7,
    Sorghum = 8,
    Rice = 9,
    Yams = 10,
    Dates = 11,
}

public enum Drink
{
    Water = 0,
    Ale = 1,
    Wine = 2,
    Cider = 3,
    Mead = 4,
    SourMilk = 5,
    RiceBeer = 6,
    MilletBeer = 7,
    PalmWine = 8,
}

public enum Fabric
{
    Wool = 0,
    Linen = 1,
    Cotton = 2,
    Hide = 3,
    Felt = 4,
    Bark = 5,
}

public enum Wealth
{
    Poor = 0,
    Middling = 1,
    Rich = 2,
}

/// <summary>What a town is short of in the last year.</summary>
public enum Lack
{
    Grain = 0,
    Metal = 1,
    Cloth = 2,
    Salt = 3,
    Timber = 4,
    Meat = 5,
    Fish = 6,
}

/// <param name="Price">In percent of the ordinary price, where the world has markets.</param>
/// <param name="Left">How much of the herd or of the fish is left, in percent.</param>
public sealed record TownLack(Lack What, int? Price, int? Left, int? Since, int? EventId);

/// <summary>How people live in one town in the last year.</summary>
/// <param name="Why">What <paramref name="Wealth"/> rests on. With it, it names the sentence.</param>
/// <param name="WhyEvent">What the chronicle says of it, where it does.</param>
/// <param name="Made">What may be made up of a people, or null where an author wrote them.</param>
public sealed record TownLife(
    EntityId Id, Crop Crop, Beast Herd, Wealth Wealth, string Why, int? WhyEvent, IReadOnlyList<TownLack> Lacks, TownWays? Made);

/// <summary>Names of lines, and the beasts and plants they speak of. All of it lives, grows or is made in or near the town.</summary>
public sealed record TownWays(
    Drink Drink, Fabric Fabric, string Poor, string Rich, string Dress, string Finery, string House, int? StoneSince, string Day,
    Species? Fish, Species? Game, Species? Greens, Species? Fruit, Species? Fur, Species? Dye, Species? Spice);

/// <summary>
/// Food, clothes and houses, town by town.
/// </summary>
/// <remarks>
/// The crop, the beast, the drink, the cloth and the walls follow the ground. What is short follows the famines,
/// the prices, the herds and the woods that other parts of the world keep, for as far as the world has them. The
/// lines are chosen among those that speak only of what the town has, the least used first.
/// </remarks>
internal static class DailyLife
{
    /// <summary>A line and what a town must have for it. See <see cref="Has"/>.</summary>
    internal sealed record Line(string Name, string Needs);

    internal static readonly Line[] Poor = Lines(
        "Pot:crop,greens Crust:bread Heads:crop,fish Nuts:bread,fruit Blood:bleeds,crop Whey:milk,crop Snare:crop,game Soup:greens,crop "
        + "Beans:crop Roof:fish Weevils:crop Meal:crop Husks:bread Market:crop,market Cold:crop,timber "
        + "Bones: Shavings:nocrop Broth:nocrop,fish Tallow:nocrop Marrow:nocrop");

    internal static readonly Line[] Rich = Lines(
        "Roast:crop Sifted:bread Wine:wine Pepper:spice Venison:game Honey:mead Butter:milk,crop Three:fish Guests: Salt: "
        + "Young: Sweet:fruit Left:crop Cellar:cool Foreign:market");

    internal static readonly Line[] Dress = Lines(
        "Layers:cold Mittens:cold Boots:cold Smoke:cold Cloak:cool Clogs:cool Hood:cool Patch:cool Two:mild Belt:mild Hat:mild Sleeves:mild "
        + "Loose:dry Veil:dry White:dry Wrap:hot Bare:hot Knee:hot Straw:hot");

    internal static readonly Line[] Finery = Lines(
        "Fur:fur Dyed:dye Hem:dye Buttons:town Silver:goldsmith Shoes: Chest: Rings:goldsmith Weight:notHot Clean: Lining:fur Feather:feathers");

    internal static readonly Line[] Houses = Lines(
        "TimberCold0:timber,cold TimberCold1:timber,cold TimberCold2:timber,cold Timber0:timber,temperate Timber1:timber,temperate "
        + "Timber2:timber,temperate Timber3:timber,temperate TimberHot0:timber,hot TimberHot1:timber,hot TimberHot2:timber,hot "
        + "Stone0:stone Stone1:stone Stone2:stone Stone3:stone,town EarthCold0:earth,cold EarthCold1:earth,cold "
        + "Earth0:earth,temperate Earth1:earth,temperate Earth2:earth,temperate EarthHot0:earth,hot EarthHot1:earth,hot EarthHot2:earth,hot");

    internal static readonly Line[] Days = Lines(
        "Farming0:Farming,crop Farming1:Farming Farming2:Farming Pastoral0:Pastoral Pastoral1:Pastoral Fishing0:Fishing Fishing1:Fishing "
        + "Mining0:Mining Mining1:Mining Trade0:Trade Trade1:Trade Trade2:Trade Crafts0:Crafts Crafts1:Crafts Crafts2:Crafts "
        + "Shrine0:Shrine Shrine1:Shrine Military0:Military Military1:Military None0:None None1:None None2:None");

    private const int Remembered = 3;

    private static Line[] Lines(string text) => text.Split(' ').Select(one => one.Split(':')).Select(pair => new Line(pair[0], pair[1])).ToArray();

    internal static List<TownLife> Of(WorldState world, Wildlife wild)
    {
        int towns = world.Settlements.Count;
        var famine = new HistoryEvent?[towns];
        var sack = new HistoryEvent?[towns];
        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Subject.Kind != EntityKind.Settlement) continue;
            if (entry.Kind == EventKind.SettlementFamine) famine[entry.Subject.Index] = entry;
            else if (entry.Kind == EventKind.SettlementSacked) sack[entry.Subject.Index] = entry;
        }

        var traffic = new double[towns];
        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (!route.StoodToTheEnd) continue;
            traffic[route.SettlementAId.Index] += route.EveTraffic ?? route.Traffic;
            traffic[route.SettlementBId.Index] += route.EveTraffic ?? route.Traffic;
        }

        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var lives = new List<TownLife>();
        foreach (Settlement town in world.Settlements)
        {
            if (!town.StoodToTheEnd) continue;
            Region region = world.Regions[town.RegionId];
            Beast herd = world.Features.Herds?.Find(town.Id)?.Beast ?? Beasts.On(region);
            Crop crop = CropOf(world, region);
            (Wealth wealth, string why, int? on) = WealthOf(world, town, traffic[town.Id.Index], famine[town.Id.Index], sack[town.Id.Index]);
            lives.Add(new TownLife(
                town.Id, crop, herd, wealth, why, on, Lacks(world, town, famine[town.Id.Index]),
                Remedies.IsFree(world, town) ? Ways(world, town, region, wild.In(region.Id), crop, herd, used) : null));
        }

        return lives;
    }

    /// <summary>The crop of a country and its people: one culture holds to its own where the ground allows two.</summary>
    private static Crop CropOf(WorldState world, Region region)
    {
        double warm = region.Temperature, rain = region.Rainfall;
        Crop[] may = region.Biome switch
        {
            Biome.Glacier => new[] { Crop.None },
            Biome.Desert => warm > 18.0 ? new[] { Crop.Dates, Crop.Barley } : new[] { Crop.Barley },
            _ when warm < 1.0 => new[] { Crop.None },
            _ when warm < 5.0 => new[] { Crop.Barley, Crop.Rye },
            _ when warm < 9.0 => rain < 0.4 ? new[] { Crop.Rye, Crop.Buckwheat } : new[] { Crop.Oats, Crop.Barley, Crop.Rye },
            _ when warm < 16.0 => rain < 0.45 ? new[] { Crop.Wheat, Crop.Barley, Crop.Millet } : new[] { Crop.Wheat, Crop.Spelt, Crop.Rye },
            _ when warm < 21.0 => rain < 0.6 ? new[] { Crop.Wheat, Crop.Millet } : new[] { Crop.Rice, Crop.Wheat },
            _ => rain < 0.5 ? new[] { Crop.Millet, Crop.Sorghum } : new[] { Crop.Rice, Crop.Yams },
        };
        return may[world.Root.Fork("crop", region.Owner.IsNone ? region.Id.ToDiscriminator() : region.Owner.ToDiscriminator()).NextInt(may.Length)];
    }

    private static (Wealth, string, int?) WealthOf(WorldState world, Settlement town, double traffic, HistoryEvent? famine, HistoryEvent? sack)
    {
        if (sack is not null && world.EndYear - sack.Year <= 15) return (Wealth.Poor, "Sacked", sack.Id);
        if (famine is not null && world.EndYear - famine.Year < Remembered) return (Wealth.Poor, "Hungry", famine.Id);
        if (town.YearsDepressed >= 8) return (Wealth.Poor, "Empty", null);
        if (town.IsOccupied) return (Wealth.Poor, "Held", null);
        if (town.Tier >= SettlementTier.Town && traffic >= 2.0) return (Wealth.Rich, "Roads", null);
        if (town.Tier >= SettlementTier.Town && town.IsCapital) return (Wealth.Rich, "Seat", null);
        if (town.Tier >= SettlementTier.Town && town.Specialization == SettlementSpecialization.Mining) return (Wealth.Rich, "Ore", null);
        if (traffic <= 0.0) return (Wealth.Middling, "Alone", null);
        return (Wealth.Middling, town.Tier >= SettlementTier.Town ? "Town" : "Village", null);
    }

    private static List<TownLack> Lacks(WorldState world, Settlement town, HistoryEvent? famine)
    {
        var lacks = new List<TownLack>();
        PriceRow? prices = world.Features.Markets?.Towns.TryGetValue(town.Id, out TownMarket? market) == true && market!.Rows.Count > 0
            && world.EndYear - market.Rows[^1].Year < 2 * Markets.TownStep ? market.Rows[^1] : null;
        bool hungry = famine is not null && world.EndYear - famine.Year < Remembered;
        if (hungry || prices?.Grain >= 150) lacks.Add(new TownLack(Lack.Grain, prices?.Grain, null, null, hungry ? famine!.Id : null));
        if (prices is { } row)
        {
            if (row.Metal >= 150) lacks.Add(new TownLack(Lack.Metal, row.Metal, null, null, null));
            if (row.Cloth >= 150) lacks.Add(new TownLack(Lack.Cloth, row.Cloth, null, null, null));
            if (row.Salt >= 150) lacks.Add(new TownLack(Lack.Salt, row.Salt, null, null, null));
        }

        int? bare = world.Features.Land?.Countries.TryGetValue(town.RegionId, out Country? country) == true ? country!.BareSince : null;
        if (bare is not null || prices?.Timber >= 150) lacks.Add(new TownLack(Lack.Timber, prices?.Timber, null, bare, null));
        if (world.Features.Herds?.Find(town.Id) is { } herd)
        {
            if (herd.Level < 0.65) lacks.Add(new TownLack(Lack.Meat, null, (int)Math.Round(herd.Level * 100.0), herd.LastSick, null));
            if (herd.Ground is { FailedYear: { } failed } ground)
            {
                lacks.Add(new TownLack(Lack.Fish, null, (int)Math.Round(ground.Stock * 100.0), failed, null));
            }
        }

        return lacks;
    }

    private static TownWays Ways(
        WorldState world, Settlement town, Region region, List<Species> wild, Crop crop, Beast herd, DetMap<string, int> used)
    {
        IRng rng = world.Root.Fork("daily", town.Id.ToDiscriminator());
        Species? fish = One("fish", WildUse.Catch, WildKind.Fish), game = One("game", WildUse.Meat, WildKind.Beast, WildKind.Bird), greens = One("greens", WildUse.Greens);
        Species? fruit = One("fruit", WildUse.Fruit), fur = One("fur", WildUse.Fur), dye = One("dye", WildUse.Dye), spice = One("spice", WildUse.Spice);
        int? stone = world.Features.TownFires?.Calamities.FirstOrDefault(one => one.SettlementId == town.Id && one.InStone)?.AnsweredYear;
        Drink drink = DrinkOf(region, crop, herd, wild, rng.Fork("drink"));
        BuildingMaterial walls = stone is null ? Remains.HousesIn(region) : BuildingMaterial.Stone;
        double warm = region.Temperature;
        bool dry = region.Rainfall < 0.35;

        bool Has(string need) => need switch
        {
            "" => true,
            "crop" => crop != Crop.None,
            "nocrop" => crop == Crop.None,
            "bread" => crop is not (Crop.None or Crop.Rice or Crop.Yams or Crop.Dates),
            "fish" => fish is not null,
            "game" => game is not null,
            "greens" => greens is not null,
            "fruit" => fruit is not null,
            "spice" => spice is not null,
            "fur" => fur is not null,
            "dye" => dye is not null,
            "feathers" => wild.Exists(one => one.Use == WildUse.Feathers),
            "milk" => herd != Beast.Swine,
            "bleeds" => herd is Beast.Cattle or Beast.Horses or Beast.Reindeer or Beast.Camels,
            "wine" => drink == Drink.Wine,
            "mead" => wild.Exists(one => one.Use == WildUse.Honey),
            "market" or "town" => town.Tier >= SettlementTier.Town,
            "goldsmith" => town.Holds(Craft.Goldsmith),
            "timber" => walls == BuildingMaterial.Timber,
            "stone" => walls == BuildingMaterial.Stone,
            "earth" => walls == BuildingMaterial.Earth,
            "cold" => warm < 3.0,
            "cool" => warm is >= 3.0 and < 11.0,
            "mild" => warm is >= 11.0 and < 20.0,
            "temperate" => warm is >= 3.0 and < 20.0,
            "dry" => warm >= 17.0 && dry,
            "hot" => warm >= 20.0,
            "notHot" => warm < 17.0,
            _ => need == town.Specialization.ToString(),
        };

        string spoken = string.Empty;
        string poor = Choose("poor", Poor), rich = Choose("rich", Rich), dress = Choose("dress", Dress), finery = Choose("finery", Finery);
        string house = Choose("house", Houses), day = Choose("day", Days);
        return new TownWays(
            drink, FabricOf(region, herd, wild), poor, rich, dress, finery, house, stone, day,
            Said("fish", fish), Said("game", game), Said("greens", greens), Said("fruit", fruit), Said("fur", fur), Said("dye", dye), Said("spice", spice));

        string Choose(string slot, Line[] lines)
        {
            Line line = Remedies.Least(used, lines.Where(one => one.Needs.Split(',').All(Has)).ToList(), one => slot + one.Name, rng.Fork(slot));
            spoken += "," + line.Needs + ",";
            return line.Name;
        }

        // Only what one of the lines speaks of.
        Species? Said(string need, Species? one) => spoken.Contains("," + need + ",", StringComparison.Ordinal) ? one : null;

        Species? One(string slot, WildUse use, params WildKind[] kinds)
        {
            List<Species> may = wild.Where(one => one.Use == use && (kinds.Length == 0 || kinds.Contains(one.Kind))).ToList();
            return may.Count == 0 ? null : rng.Fork(slot).Pick(may);
        }
    }

    private static Drink DrinkOf(Region region, Crop crop, Beast herd, List<Species> wild, IRng rng)
    {
        var may = new List<Drink>();
        if (crop is Crop.Rye or Crop.Barley or Crop.Oats or Crop.Wheat or Crop.Spelt or Crop.Buckwheat) may.Add(Drink.Ale);
        if (crop == Crop.Rice) may.Add(Drink.RiceBeer);
        if (crop is Crop.Millet or Crop.Sorghum) may.Add(Drink.MilletBeer);
        if (region.Temperature is >= 12.0 and < 21.0 && region.Rainfall < 0.65) may.Add(Drink.Wine);
        if (herd is Beast.Horses or Beast.Camels) may.Add(Drink.SourMilk);
        if (wild.Exists(one => one.Name == "appleTrees")) may.Add(Drink.Cider);
        if (wild.Exists(one => one.Name == "bees")) may.Add(Drink.Mead);
        if (wild.Exists(one => one.Name is "datePalms" or "oilPalms")) may.Add(Drink.PalmWine);
        return may.Count == 0 ? Drink.Water : rng.Pick(may);
    }

    private static Fabric FabricOf(Region region, Beast herd, List<Species> wild)
    {
        if (region.Temperature < 3.0) return Fabric.Hide;
        if (region.Temperature >= 20.0) return region.Rainfall > 0.7 && !wild.Exists(one => one.Name == "wildCotton") ? Fabric.Bark : Fabric.Cotton;
        if (herd == Beast.Horses) return Fabric.Felt;
        if (herd is Beast.Sheep or Beast.Goats or Beast.Camels) return Fabric.Wool;
        return region.Temperature > 7.0 && (region.HasRiver || wild.Exists(one => one.Name == "wildFlax")) ? Fabric.Linen : Fabric.Wool;
    }
}
