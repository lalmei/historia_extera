using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// How a house of letters looks, written once when it is founded (#241).
/// </summary>
/// <remarks>
/// The building follows the tradition its people raise their holy places in, and the air of the place
/// follows the ground it stands on in that year. Every line is a whole sentence without a name in it, so
/// the viewer can give it in another language.
/// </remarks>
internal static class HouseOfLettersProse
{
    public static HouseOfLettersDescription Compose(
        WorldState world, EntityId id, HouseOfLettersKind kind, Settlement town)
    {
        IRng lore = world.Root.Fork("house-lore", id.ToDiscriminator());
        Region region = world.Regions[town.RegionId];
        Culture culture = world.CultureOf(world.Civilizations[town.CivilizationId]);
        SacredTradition tradition = HolySites.TraditionOf(world, culture, region, lore);

        return new HouseOfLettersDescription(
            tradition,
            lore.Pick(Buildings(tradition, kind)),
            lore.Pick(Interiors(kind)),
            lore.Pick(Atmospheres(HolySites.SettingOf(town, region, independent: false))));
    }

    private static string[] Buildings(SacredTradition tradition, HouseOfLettersKind kind) =>
        (tradition, kind) switch
        {
            (SacredTradition.Nordic, HouseOfLettersKind.MonasteryLibrary) => new[]
            {
                "A tarred timber loft above the cloister, reached by a ladder.",
            },
            (SacredTradition.Nordic, HouseOfLettersKind.Library) => new[]
            {
                "A long timber hall on a stone footing, with one tall window at the gable.",
                "A turf-roofed hall with carved door posts and a floor raised against the damp.",
            },
            (SacredTradition.Nordic, _) => new[]
            {
                "Three timber halls around a yard, joined by covered walks.",
            },
            (SacredTradition.Classical, HouseOfLettersKind.MonasteryLibrary) => new[]
            {
                "A vaulted room off the cloister, with a marble sill to read at.",
            },
            (SacredTradition.Classical, HouseOfLettersKind.Library) => new[]
            {
                "A marble hall behind a row of columns, with niches cut for the rolls.",
                "A round reading room under a shallow dome, lit from the top.",
            },
            (SacredTradition.Classical, _) => new[]
            {
                "A long colonnade with a lecture room opening behind every fourth column.",
            },
            (SacredTradition.Steppe, HouseOfLettersKind.MonasteryLibrary) => new[]
            {
                "A whitewashed cell with thick walls and a single high window.",
            },
            (SacredTradition.Steppe, HouseOfLettersKind.Library) => new[]
            {
                "A mud-brick hall under a turquoise dome, with a shaded court before it.",
                "A square brick tower with one room of books on each floor.",
            },
            (SacredTradition.Steppe, _) => new[]
            {
                "A walled court with a pool in the middle and teaching rooms on all four sides.",
            },
            (_, HouseOfLettersKind.MonasteryLibrary) => new[]
            {
                "A log room beside the chapel, set on stilts above the wet ground.",
            },
            (_, HouseOfLettersKind.Library) => new[]
            {
                "A tall wooden house with a shingled dome and a gallery round the inside.",
                "A stone undercroft with a painted wooden hall built on top of it.",
            },
            _ => new[]
            {
                "A cluster of painted wooden houses, each with a master's name over the door.",
            },
        };

    private static string[] Interiors(HouseOfLettersKind kind) => kind switch
    {
        HouseOfLettersKind.MonasteryLibrary => new[]
        {
            "The books lie flat in chests, and the copyists work beside them.",
            "A single press holds the books, with two locks and two keepers for the keys.",
            "The shelves run along one wall, and the writing desks along the other.",
        },
        HouseOfLettersKind.Library => new[]
        {
            "The books are chained to sloping desks, and are read where they lie.",
            "The books stand in tall presses, and a lamp is never carried past the door.",
            "A list of every book is painted on the wall, with room left below it.",
        },
        _ => new[]
        {
            "The books are kept in the great room, and the students copy what they need.",
            "Each master keeps a press of books, and the rest are shared by all.",
            "Benches fill the hall, and the books are read aloud from a high desk.",
        },
    };

    private static string[] Atmospheres(HolySites.Setting setting) => setting switch
    {
        HolySites.Setting.Sea => new[]
        {
            "It smells of salt and tar, and the pages have to be aired in summer.",
            "Gulls can be heard from every desk.",
        },
        HolySites.Setting.River => new[]
        {
            "The river can be heard below, and in spring the lowest shelves are emptied.",
            "Mist comes in with the readers on autumn mornings.",
        },
        HolySites.Setting.Marsh => new[]
        {
            "Pans of coals burn all year to keep the damp off the bindings.",
            "The whole place smells of peat smoke and wet leather.",
        },
        HolySites.Setting.Height => new[]
        {
            "The air is thin and dry, and the ink freezes in winter.",
            "Snow closes the door for weeks, and those inside read on.",
        },
        HolySites.Setting.Dry => new[]
        {
            "It is the coolest room in the town, and not everybody inside is reading.",
            "Fine dust gets into every binding, and a boy is paid to brush it out.",
        },
        HolySites.Setting.Wood => new[]
        {
            "It smells of resin, and the light comes in green.",
            "Rain on the shingles is the loudest thing in it.",
        },
        _ => new[]
        {
            "The noise of the market stops at the door.",
            "It is warm, dim, and smells of leather and glue.",
        },
    };
}
