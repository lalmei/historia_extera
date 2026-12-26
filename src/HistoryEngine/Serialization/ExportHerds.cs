using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Herds, fisheries and the sickness of beasts.</summary>
/// <param name="SampleYears">Years between two entries of <c>Levels</c> and <c>Stocks</c>.</param>
/// <param name="Towns">What each town kept, those that stand empty included, in the order of their ids.</param>
/// <param name="Grounds">The waters that were fished. Several towns may share one.</param>
/// <param name="Murrains">Every sickness of beasts, in order.</param>
public sealed record ExportHerds(
    int SampleYears,
    IReadOnlyList<ExportTownHerd> Towns,
    IReadOnlyList<ExportFishingGround> Grounds,
    IReadOnlyList<ExportMurrain> Murrains)
{
    internal static ExportHerds? Of(WorldState world)
    {
        if (world.Features.Herds is not { } herds) return null;

        var towns = new List<ExportTownHerd>(herds.Towns.Count);
        foreach (TownHerd herd in herds.Towns.Values)
        {
            towns.Add(new ExportTownHerd(
                herd.SettlementId, herd.Beast, herd.StartYear, new List<int>(herd.Levels), herd.Ground?.Key));
        }

        var grounds = new List<ExportFishingGround>(herds.Grounds.Count);
        foreach (FishingGround ground in herds.Grounds.Values)
        {
            grounds.Add(new ExportFishingGround(
                ground.Key, ground.IsLake ? true : null, ground.StartYear, new List<int>(ground.Stocks)));
        }

        var murrains = new List<ExportMurrain>(herds.Murrains.Count);
        foreach (Murrain murrain in herds.Murrains)
        {
            var visits = new List<ExportMurrainVisit>(murrain.Visits.Count);
            foreach (MurrainVisit visit in murrain.Visits)
            {
                visits.Add(new ExportMurrainVisit(
                    visit.SettlementId, visit.Year, visit.FromId.IsNone ? null : visit.FromId,
                    (int)Math.Round(visit.Lost * 100.0)));
            }

            murrains.Add(new ExportMurrain(
                murrain.Name, murrain.Beast, murrain.OriginId, murrain.StartYear, murrain.EndYear, visits));
        }

        return new ExportHerds(HerdState.SampleYears, towns, grounds, murrains);
    }
}

/// <param name="Levels">
/// The herd every <see cref="ExportHerds.SampleYears"/> since <paramref name="From"/>, in hundredths of what
/// its pastures carry in an ordinary year.
/// </param>
/// <param name="Ground">The <see cref="ExportFishingGround.Id"/> of its water, absent for a town with none.</param>
public sealed record ExportTownHerd(
    EntityId SettlementId, Beast Beast, int From, IReadOnlyList<int> Levels, int? Ground);

/// <param name="Lake">Absent for the sea.</param>
/// <param name="Stocks">The fish left, in hundredths of what untouched water holds.</param>
public sealed record ExportFishingGround(int Id, bool? Lake, int From, IReadOnlyList<int> Stocks);

/// <param name="EndYear">Absent while it lasts.</param>
public sealed record ExportMurrain(
    string Name, Beast Beast, EntityId OriginId, int StartYear, int? EndYear, IReadOnlyList<ExportMurrainVisit> Towns);

/// <param name="FromId">The town it came from, absent where it began.</param>
/// <param name="Lost">The part of the herd that died, in hundredths.</param>
public sealed record ExportMurrainVisit(EntityId SettlementId, int Year, EntityId? FromId, int Lost);
