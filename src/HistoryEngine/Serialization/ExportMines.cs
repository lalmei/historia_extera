using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Seams run out, and new ones are found.</summary>
/// <param name="Deposits">Every region somebody has mined or found ore in, in id order.</param>
public sealed record ExportMines(IReadOnlyList<ExportDeposit> Deposits)
{
    internal static ExportMines? Of(WorldState world)
    {
        if (world.Features.Mines is not { } mines) return null;

        var deposits = new List<ExportDeposit>();
        foreach ((EntityId id, Deposit deposit) in mines.Deposits)
        {
            deposits.Add(new ExportDeposit(
                RegionId: id,
                TownId: deposit.TownId.IsNone ? null : deposit.TownId,
                WorkedOutYear: deposit.WorkedOutYear,
                Seams: deposit.Seams.Select(seam => new ExportSeam(
                    Metal: seam.Metal,
                    Grade: seam.Grade,
                    Deep: seam.Deep ? true : null,
                    Left: seam.Left / seam.Size,
                    FoundYear: seam.FoundYear,
                    FoundBy: seam.FoundBy,
                    WorkedFrom: seam.WorkedFrom,
                    GaveOutYear: seam.GaveOutYear,
                    QuarterYears: seam.QuarterYears.Count == 0 ? null : seam.QuarterYears)).ToList()));
        }

        return new ExportMines(deposits);
    }
}

/// <summary>The ore of one region, as far as it has been found.</summary>
/// <param name="TownId">The last town that worked it. Absent while it only has been found.</param>
/// <param name="WorkedOutYear">The year the last known seam gave out. Absent while one is left.</param>
/// <param name="Seams">In the order they were found.</param>
public sealed record ExportDeposit(
    EntityId RegionId, EntityId? TownId, int? WorkedOutYear, IReadOnlyList<ExportSeam> Seams);

/// <summary>One body of ore.</summary>
/// <param name="Deep">True when it lies below the first shafts.</param>
/// <param name="Left">Share of it still in the ground in the last year.</param>
/// <param name="FoundBy">The town whose people found it.</param>
/// <param name="WorkedFrom">The first year anybody worked it. Absent when nobody has.</param>
/// <param name="GaveOutYear">The year it gave out. Absent while there is some left.</param>
/// <param name="QuarterYears">The years three quarters, half and a quarter of it were left, as far as it got.</param>
public sealed record ExportSeam(
    Metal Metal,
    SeamGrade Grade,
    bool? Deep,
    double Left,
    int FoundYear,
    EntityId FoundBy,
    int? WorkedFrom,
    int? GaveOutYear,
    IReadOnlyList<int>? QuarterYears);
