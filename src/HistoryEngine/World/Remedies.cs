using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What a remedy is taken for. Explicit values: part of the export.</summary>
public enum Ail
{
    Fever = 0,
    Wound = 1,
    Cough = 2,
    Stomach = 3,

    /// <summary>A sickness of the herds.</summary>
    Beasts = 4,
}

/// <summary>What a remedy does, whatever people say of it.</summary>
public enum CureEffect
{
    Helps = 0,
    Nothing = 1,
    Harms = 2,
}

/// <summary>Who knows how it is made.</summary>
public enum CureKeeper
{
    /// <summary>The apothecaries of a town. The history says that it keeps some.</summary>
    Apothecary = 0,

    /// <summary>A library or a university that stands.</summary>
    House = 1,

    /// <summary>A book on the apothecary's craft that was not lost.</summary>
    Book = 2,
    Herbalist = 3,
    Midwife = 4,
    Physician = 5,

    /// <summary>The keepers of a holy place.</summary>
    Shrine = 6,

    // The rest are nobody the history names.
    Grandmothers = 7,
    Herders = 8,
    Soldiers = 9,
    Sailors = 10,
    Everybody = 11,
}

/// <param name="Way">How it is prepared. With the ail it names the sentence.</param>
/// <param name="Of">The plant or the beast it is made from, which grows or lives there. None for some.</param>
/// <param name="KeeperId">The town, the house, the book or the holy place, for those the history names.</param>
public sealed record Remedy(Ail Ail, string Way, Species? Of, CureEffect Effect, CureKeeper Keeper, EntityId KeeperId);

/// <summary>What the people of one realm take in one kind of country.</summary>
public sealed record RemedySet(EntityId RealmId, IReadOnlyList<EntityId> Regions, IReadOnlyList<Remedy> Cures);

/// <summary>
/// What people take when they are ill, made from what grows where they live.
/// </summary>
/// <remarks>
/// Colour for a story. No line gives an amount, and what is poisonous in <see cref="Wildlife"/> is in no remedy.
/// Nothing here is about a realm an author wrote unless <see cref="WorldFeatures.FreePeoples"/> is on.
/// </remarks>
internal static class Remedies
{
    /// <param name="Of">The species it may be made from. Empty when it needs none.</param>
    internal sealed record Way(Ail Ail, string Name, CureEffect Effect, string[] Of);

    internal static readonly Way[] Ways =
    {
        New(Ail.Fever, "BarkTea", CureEffect.Helps, "willows poplars birches"),
        New(Ail.Fever, "LeafTea", CureEffect.Helps, "yarrow limeTrees hibiscus wormwood mint"),
        New(Ail.Fever, "Sour", CureEffect.Helps, "tamarinds cranberries bilberries cloudberries brambles"),
        New(Ail.Fever, "Pillow", CureEffect.Nothing, "chamomile heather cottonGrass thyme featherGrass wildCotton"),
        New(Ail.Fever, "Smoke", CureEffect.Nothing, "junipers camphorTrees incenseTrees sage acacias"),
        New(Ail.Fever, "WetSheet", CureEffect.Helps, ""),
        New(Ail.Fever, "Sweat", CureEffect.Harms, ""),
        New(Ail.Fever, "Leeches", CureEffect.Harms, "leeches"),
        New(Ail.Wound, "Press", CureEffect.Helps, "yarrow ribwort aloes sage"),
        New(Ail.Wound, "Moss", CureEffect.Helps, "mosses"),
        New(Ail.Wound, "Resin", CureEffect.Helps, "pines firs spruces myrrhBushes"),
        New(Ail.Wound, "Honey", CureEffect.Helps, "bees"),
        New(Ail.Wound, "Dung", CureEffect.Harms, ""),
        New(Ail.Wound, "Web", CureEffect.Nothing, ""),
        New(Ail.Wound, "Ash", CureEffect.Harms, "oaks tamarisks birches mangroves saltbush bamboos dwarfWillows"),
        New(Ail.Wound, "Grease", CureEffect.Nothing, "bears badgers marmots seals geese butterTrees oilPalms"),
        New(Ail.Wound, "Blade", CureEffect.Nothing, ""),
        New(Ail.Cough, "Syrup", CureEffect.Helps, "thyme sage liquorice ginger limeTrees angelica"),
        New(Ail.Cough, "Steam", CureEffect.Helps, "pines spruces firs camphorTrees mint"),
        New(Ail.Cough, "MossTea", CureEffect.Helps, "lichens"),
        New(Ail.Cough, "ChestFat", CureEffect.Nothing, "badgers bears geese marmots seals"),
        New(Ail.Cough, "Pipe", CureEffect.Harms, "ribwort junipers heather elephantGrass reeds"),
        New(Ail.Cough, "Snails", CureEffect.Nothing, "snails"),
        New(Ail.Cough, "Milk", CureEffect.Nothing, ""),
        New(Ail.Cough, "Stairs", CureEffect.Harms, ""),
        New(Ail.Stomach, "Tea", CureEffect.Helps, "mint chamomile ginger sage angelica cinnamonTrees"),
        New(Ail.Stomach, "Bitter", CureEffect.Helps, "gentians wormwood rhubarb yarrow"),
        New(Ail.Stomach, "Dried", CureEffect.Helps, "bilberries figTrees brambles baobabs"),
        New(Ail.Stomach, "Clay", CureEffect.Nothing, ""),
        New(Ail.Stomach, "Stone", CureEffect.Helps, ""),
        New(Ail.Stomach, "Fast", CureEffect.Harms, ""),
        New(Ail.Stomach, "SeaWater", CureEffect.Harms, ""),
        New(Ail.Stomach, "Belt", CureEffect.Nothing, "snakes vipers eels crocodiles"),
        New(Ail.Beasts, "SmokeDoor", CureEffect.Nothing, "junipers sage incenseTrees heather camphorTrees"),
        New(Ail.Beasts, "Tar", CureEffect.Helps, "pines birches firs larches"),
        New(Ail.Beasts, "Collar", CureEffect.Nothing, "wildGarlic wildOnions nettles pepper"),
        New(Ail.Beasts, "Drench", CureEffect.Helps, "wormwood oaks gentians acacias"),
        New(Ail.Beasts, "Apart", CureEffect.Helps, ""),
        New(Ail.Beasts, "Round", CureEffect.Nothing, ""),
        New(Ail.Beasts, "Swim", CureEffect.Harms, ""),
        New(Ail.Beasts, "Salt", CureEffect.Helps, ""),
        New(Ail.Beasts, "Bury", CureEffect.Nothing, ""),
    };

    private static Way New(Ail ail, string name, CureEffect effect, string of) =>
        new(ail, name, effect, of.Split(' ', StringSplitOptions.RemoveEmptyEntries));

    internal static List<RemedySet> Of(WorldState world, Wildlife wild)
    {
        var groups = new DetMap<string, (EntityId Realm, List<EntityId> Regions)>(StringComparer.Ordinal);
        var order = new List<string>();
        var towns = new List<Settlement>?[world.Regions.Count];
        foreach (Settlement town in world.Settlements)
        {
            if (!town.StoodToTheEnd) continue;
            (towns[town.RegionId.Index] ??= new List<Settlement>()).Add(town);
        }

        foreach (Region region in world.Regions)
        {
            if (towns[region.Id.Index] is not { } here || wild.Of(region.Id).Count == 0) continue;
            EntityId realm = here[0].CivilizationId;
            if (!IsFree(world, realm) || here.Exists(town => !IsFree(world, town))) continue;

            // One people in one kind of country. The river or the hill of a region does not make it another.
            string key = realm + "/" + wild.Of(region.Id)[0].ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (!groups.TryGetValue(key, out var group))
            {
                groups[key] = group = (realm, new List<EntityId>());
                order.Add(key);
            }

            group.Regions.Add(region.Id);
        }

        var used = new DetMap<string, int>(StringComparer.Ordinal);
        var sets = new List<RemedySet>();
        foreach (string key in order)
        {
            (EntityId realm, List<EntityId> regions) = groups[key];
            sets.Add(new RemedySet(realm, regions, Cures(world, wild, realm, regions, towns, used, sets.Count)));
        }

        return sets;
    }

    private static List<Remedy> Cures(
        WorldState world, Wildlife wild, EntityId realm, List<EntityId> regions, List<Settlement>?[] towns, DetMap<string, int> used, int set)
    {
        // Only what all of these regions have, so that a page never speaks of a plant that is not on it.
        List<Species> grows = wild.In(regions[0]);
        foreach (EntityId id in regions) grows = grows.Intersect(wild.In(id)).ToList();
        var here = regions.SelectMany(id => towns[id.Index]!).ToList();
        bool coast = regions.TrueForAll(id => world.Regions[id].IsCoastal), river = regions.TrueForAll(id => world.Regions[id].HasRiver);
        List<(CureKeeper Keeper, EntityId Id)> keepers = Keepers(world, realm, here, coast);

        var cures = new List<Remedy>();
        foreach (Ail ail in Enum.GetValues<Ail>())
        {
            IRng rng = world.Root.Fork("remedy", realm.ToDiscriminator()).Fork("set", regions[0].Index).Fork("ail", (int)ail);
            List<Way> may = Ways.Where(way => way.Ail == ail
                && (way.Of.Length == 0 || grows.Exists(one => way.Of.Contains(one.Name)))
                && (way.Name != "SeaWater" || coast) && (way.Name != "Swim" || river)).ToList();
            Way chosen = Least(used, may, way => "way" + ail + way.Name, rng.Fork("way"));
            List<Species> from = grows.Where(one => chosen.Of.Contains(one.Name)).ToList();
            Species? of = from.Count == 0 ? null : Least(used, from, one => "of" + one.Name, rng.Fork("of"));

            // A herder is asked about beasts, and nobody else is but the learned.
            List<(CureKeeper Keeper, EntityId Id)> ask = keepers.Where(one => Asked(one.Keeper, ail)).ToList();
            (CureKeeper keeper, EntityId id) = Least(used, ask, one => "keeper" + one.Keeper, rng.Fork("keeper"));
            cures.Add(new Remedy(ail, chosen.Name, of, chosen.Effect, keeper, id));
        }

        return cures;
    }

    private static bool Asked(CureKeeper keeper, Ail ail) => keeper switch
    {
        CureKeeper.Herders => ail is Ail.Beasts or Ail.Wound,
        CureKeeper.Soldiers => ail == Ail.Wound,
        CureKeeper.Sailors => ail is Ail.Fever or Ail.Stomach,
        CureKeeper.Midwife or CureKeeper.Physician or CureKeeper.Grandmothers => ail != Ail.Beasts,
        _ => true,
    };

    private static List<(CureKeeper, EntityId)> Keepers(WorldState world, EntityId realm, List<Settlement> here, bool coast)
    {
        var all = new List<(CureKeeper, EntityId)>
        {
            (CureKeeper.Grandmothers, EntityId.None), (CureKeeper.Herders, EntityId.None), (CureKeeper.Everybody, EntityId.None),
        };
        if (coast) all.Add((CureKeeper.Sailors, EntityId.None));
        if (here.Exists(town => town.Specialization == SettlementSpecialization.Military)) all.Add((CureKeeper.Soldiers, EntityId.None));

        foreach (Settlement town in here)
        {
            if (town.Holds(Craft.Apothecary)) Add(CureKeeper.Apothecary, town.Id);
            foreach (TownTradeSpan trade in town.TradesIn(world) ?? Array.Empty<TownTradeSpan>())
            {
                if (trade.Steps[^1] == 0) continue;
                if (trade.Trade == "herbalist") Add(CureKeeper.Herbalist, town.Id);
                if (trade.Trade == "midwife") Add(CureKeeper.Midwife, town.Id);
                if (trade.Trade == "physician") Add(CureKeeper.Physician, town.Id);
            }
        }

        foreach (HouseOfLetters house in world.HousesOfLetters)
        {
            if (house.IsStanding && here.Exists(town => town.Id == house.SettlementId)) Add(CureKeeper.House, house.Id);
        }

        foreach (HolySite site in world.HolySites)
        {
            if (site.IsWithinSettlement && here.Exists(town => town.Id == site.SettlementId)) Add(CureKeeper.Shrine, site.Id);
        }

        foreach (Artifact work in world.Artifacts)
        {
            if (work.TomeContents is not { Kind: TomeContentKind.CraftManual, Teaches.Craft: Craft.Apothecary } || work.LostYear is not null) continue;
            if (work.Provenance.Count > 0 && work.Provenance[^1].SettlementId is { IsNone: false } kept
                && world.Settlements[kept].CivilizationId == realm) Add(CureKeeper.Book, work.Id);
        }

        return all;

        // The first of each kind is enough: they are the oldest.
        void Add(CureKeeper keeper, EntityId id)
        {
            if (!all.Exists(one => one.Item1 == keeper)) all.Add((keeper, id));
        }
    }

    /// <summary>One of those used least so far, so that a world does not repeat itself at every turn.</summary>
    internal static T Least<T>(DetMap<string, int> used, IReadOnlyList<T> of, Func<T, string> key, IRng rng)
    {
        int least = of.Min(one => used.GetOrDefault(key(one), 0));
        T chosen = rng.Pick(of.Where(one => used.GetOrDefault(key(one), 0) == least).ToList());
        used[key(chosen)] = least + 1;
        return chosen;
    }

    /// <summary>Whether something may be made up for a realm: it is not an author's, or the author said so.</summary>
    internal static bool IsFree(WorldState world, EntityId realm) =>
        world.Config.Features.HasFlag(WorldFeatures.FreePeoples) || world.Peoples?.IsWritten(realm) != true;

    internal static bool IsFree(WorldState world, Settlement town) =>
        world.Config.Features.HasFlag(WorldFeatures.FreePeoples) || !Folklore.Written(world, town);
}
