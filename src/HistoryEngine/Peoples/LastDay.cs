using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>The day a whole world ends, when its author wrote that it does.</summary>
/// <remarks>
/// <para>Everything dated 0 in a pack is dated from this day, so it falls once the last year has been
/// lived: every system has run, and nothing after it will.</para>
///
/// <para><b>No town outlasts it.</b> People may. Whoever the author wrote about ends as the author says.
/// For anybody else it is a roll of their own, better near the sea, and all that is known of those who
/// reached a boat is that they did: what became of them is another story, and the author's.</para>
///
/// <para>One line tells of the day, one of each town and one of each person. The things and the books that
/// were in the towns are lost with them and say so in their own record, without a line each.</para>
///
/// <para>What only describes the last year, such as how a town eats or how far its neighbours are, describes
/// the eve of this day: <see cref="Settlement.StoodToTheEnd"/> and <see cref="TradeRoute.StoodToTheEnd"/>.</para>
/// </remarks>
internal static class LastDay
{
    public static bool Falls(WorldState world, int year) =>
        year == world.EndYear && world.Peoples?.Pack.Ending is not null;

    public static void Fall(WorldState world, int year)
    {
        AuthoredEnding ending = world.Peoples!.Pack.Ending!;
        List<Civilization> realms = world.ActiveCivilizations().ToList();
        world.Chronicle.Record(
            year,
            EventKind.WorldEnded,
            EntityId.None,
            extra: realms.Select(realm => realm.Id).ToArray(),
            data: Chronicle.Data(("name", ending.Name), ("text", ending.Text)));

        // Decided while the towns still stand: how near the sea somebody was is the whole question.
        var fates = new List<(Figure Figure, FigureFate Fate)>();
        foreach (Figure figure in world.Figures)
        {
            if (figure.IsAlive) fates.Add((figure, FateOf(world, ending, figure, year)));
        }

        foreach (Settlement town in world.Settlements)
        {
            if (town.IsActive) End(world, town, ending, year);
        }

        foreach (TradeRoute route in world.TradeRoutes)
        {
            if (!route.IsActive) continue;

            route.EndedYear = year;
            route.Status = TradeRouteStatus.Closed;
            route.EveTraffic = route.Traffic;
            route.Traffic = 0.0;
        }

        foreach ((Figure figure, FigureFate fate) in fates)
        {
            if (fate == FigureFate.Died)
            {
                Houses.Die(world, figure, year, DeathCause.WorldEnded, ending.Name);
                continue;
            }

            figure.Fate = fate;
            Letters.Outlive(world, figure, year);
            world.Chronicle.Record(
                year,
                EventKind.FigureOutlived,
                figure.Id,
                obj: figure.CivilizationId,
                location: world.ResidenceOf(figure),
                data: Chronicle.Data(
                    ("name", ending.Name),
                    (Narration.VoiceDataKey, fate switch
                    {
                        FigureFate.AtSea => "sea",
                        FigureFate.Unknown => "unknown",
                        _ => "survived",
                    })));
        }
    }

    private static FigureFate FateOf(WorldState world, AuthoredEnding ending, Figure figure, int year)
    {
        if (world.History is { } history)
        {
            foreach (HistoryLock.Entry entry in history.Entries)
            {
                if (entry.Cast != figure.Id) continue;
                if (entry.Fact.Fate is { } written) return written;
                if (entry.Fact.Dies is { } dies && HistoryLock.YearOf(world.EndYear, dies) == year) return FigureFate.Died;
            }
        }

        EntityId home = world.ResidenceOf(figure);
        bool coast = world.Settlements.Contains(home)
            && world.Regions[world.Settlements[home].RegionId].IsCoastal;
        return world.Root.Fork("last-day", figure.Id.ToDiscriminator()).Chance(coast ? ending.AtSeaFromCoast : ending.AtSea)
            ? FigureFate.AtSea
            : FigureFate.Died;
    }

    private static void End(WorldState world, Settlement town, AuthoredEnding ending, int year)
    {
        town.AbandonedYear = year;
        town.EndedWithWorld = true;
        world.Chronicle.Record(
            year,
            EventKind.SettlementAbandoned,
            town.Id,
            obj: town.CivilizationId,
            location: town.RegionId,
            data: Chronicle.Data((Narration.VoiceDataKey, "ended"), ("cause", ending.Name)));

        HouseOfLetters? house = HousesOfLetters.At(world, town.Id);
        EntityId kept = house?.Id ?? EntityId.None;
        foreach (Artifact thing in world.Artifacts)
        {
            EntityId with = thing.Kind == ArtifactKind.Tome ? kept : EntityId.None;
            if (thing.IsExtant && thing.HolderId == town.Id) thing.Lose(year, ending.Name, LossFate.Destroyed, with);
            thing.TomeContents?.LoseCopyAt(town.Id, year, ending.Name, LossFate.Destroyed, with);
        }

        house?.End(year, HouseOfLettersEnd.Destroyed, ending.Name);
    }
}
