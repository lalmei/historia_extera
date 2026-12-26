using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>What <see cref="WorldFeatures.Nature"/> adds to a world file.</summary>
/// <param name="Species">Every beast and plant that lives somewhere in this world.</param>
/// <param name="Countries">What lives on each kind of ground, and in which regions.</param>
/// <param name="Remedies">What people take when they are ill. Made up, and never of an author's people without leave.</param>
/// <param name="Towns">How people live in each town that is still lived in.</param>
public sealed record ExportNature(
    IReadOnlyList<ExportSpecies> Species,
    IReadOnlyList<ExportWildCountry> Countries,
    IReadOnlyList<ExportRemedySet> Remedies,
    IReadOnlyList<ExportTownLife> Towns)
{
    internal static ExportNature? Of(WorldState world)
    {
        Wildlife wild = Wildlife.Of(world);
        var place = new DetMap<string, int>(StringComparer.Ordinal);
        var species = new List<ExportSpecies>();
        foreach (Species one in Wildlife.Catalogue)
        {
            if (!wild.Countries.Any(country => country.Species.Contains(one))) continue;
            place[one.Name] = species.Count;
            species.Add(new ExportSpecies(one.Name, one.Kind, one.Use, one.Danger, one.Season));
        }

        var regions = wild.Countries.Select(_ => new List<int>()).ToArray();
        foreach (Region region in world.Regions)
        {
            foreach (int list in wild.Of(region.Id)) regions[list].Add(region.Id.Index);
        }

        return new ExportNature(
            species,
            wild.Countries.Select((one, i) => new ExportWildCountry(one.Kind, one.Species.Select(of => place[of.Name]).ToArray(), regions[i])).ToArray(),
            World.Remedies.Of(world, wild).Select(set => new ExportRemedySet(set.RealmId, set.Regions, set.Cures.Select(one => new ExportRemedy(
                one.Ail, one.Way, one.Of?.Name, one.Effect, one.Keeper, one.KeeperId.IsNone ? null : one.KeeperId)).ToArray())).ToArray(),
            DailyLife.Of(world, wild).Select(ExportTownLife.From).ToArray());
    }
}

/// <param name="Name">The key of its name in the viewer's language files.</param>
/// <param name="Season">When it is seen, gathered or feared.</param>
public sealed record ExportSpecies(string Name, WildKind Kind, WildUse? Use, WildDanger? Danger, WildSeason Season);

/// <param name="Species">Places in <see cref="ExportNature.Species"/>.</param>
/// <param name="Regions">Places in the world's own list of regions.</param>
public sealed record ExportWildCountry(WildGroundKind Kind, IReadOnlyList<int> Species, IReadOnlyList<int> Regions);

/// <summary>What the people of one realm take, in regions with the same beasts and plants.</summary>
public sealed record ExportRemedySet(EntityId RealmId, IReadOnlyList<EntityId> Regions, IReadOnlyList<ExportRemedy> Cures);

/// <param name="Way">With <paramref name="Ail"/> it names the sentence.</param>
/// <param name="Of">The plant or beast it is made from.</param>
/// <param name="KeeperId">The town, the house, the book or the holy place that knows it, where the history has one.</param>
public sealed record ExportRemedy(Ail Ail, string Way, string? Of, CureEffect Effect, CureKeeper Keeper, EntityId? KeeperId);

/// <summary>One town in the last year. The names of lines are absent for a people an author wrote.</summary>
/// <param name="Why">With <paramref name="Wealth"/> it names the sentence.</param>
public sealed record ExportTownLife(
    EntityId Id, Crop Crop, Beast Herd, Wealth Wealth, string Why, int? WhyEvent, IReadOnlyList<TownLack> Lacks,
    Drink? Drink, Fabric? Fabric, string? Poor, string? Rich, string? Dress, string? Finery, string? House, int? StoneSince, string? Day,
    string? Fish, string? Game, string? Greens, string? Fruit, string? Fur, string? Dye, string? Spice)
{
    /// <summary>Only the things that a line of the town may speak of.</summary>
    internal static ExportTownLife From(TownLife one) => new(
        one.Id, one.Crop, one.Herd, one.Wealth, one.Why, one.WhyEvent, one.Lacks,
        one.Made?.Drink, one.Made?.Fabric, one.Made?.Poor, one.Made?.Rich, one.Made?.Dress, one.Made?.Finery, one.Made?.House,
        one.Made?.StoneSince, one.Made?.Day,
        one.Made?.Fish?.Name, one.Made?.Game?.Name, one.Made?.Greens?.Name, one.Made?.Fruit?.Name, one.Made?.Fur?.Name, one.Made?.Dye?.Name,
        one.Made?.Spice?.Name);
}
