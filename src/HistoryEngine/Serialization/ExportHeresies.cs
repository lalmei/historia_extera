using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Teachings held against a faith by its own people.</summary>
public sealed record ExportHeresies(IReadOnlyList<ExportHeresy> All)
{
    internal static ExportHeresies? Of(WorldState world) =>
        world.Features.Heresies is not { } state
            ? null
            : new ExportHeresies(state.All
                .Select(one => new ExportHeresy(
                    one.FaithId,
                    one.OriginId,
                    one.LeaderId.IsNone ? null : one.LeaderId,
                    one.Year,
                    one.Claim,
                    one.EndedYear,
                    one.EndedYear is null ? null : one.End,
                    one.BecameId.IsNone ? null : one.BecameId,
                    one.PeakTowns,
                    one.Reached.ToArray(),
                    one.CondemnedBy.ToArray(),
                    one.Trials,
                    one.Dead,
                    one.Following
                        .Select(held => new ExportHeresyFollowing(held.Key, Math.Round(held.Value, 2)))
                        .ToArray()))
                .ToArray());
}

/// <param name="Claim">What it says, to be read after "that".</param>
/// <param name="End">Absent while it is still held.</param>
/// <param name="BecameId">The faith its followers founded, when they did.</param>
/// <param name="Reached">Every town where it was ever held, in the order it came there.</param>
/// <param name="Dead">How many died of the trials.</param>
/// <param name="Following">Where it is held in the last year, and by what share of the faithful.</param>
public sealed record ExportHeresy(
    EntityId FaithId,
    EntityId OriginId,
    EntityId? LeaderId,
    int Year,
    string Claim,
    int? EndedYear,
    HeresyEnd? End,
    EntityId? BecameId,
    int PeakTowns,
    IReadOnlyList<EntityId> Reached,
    IReadOnlyList<EntityId> CondemnedBy,
    int Trials,
    int Dead,
    IReadOnlyList<ExportHeresyFollowing> Following);

public sealed record ExportHeresyFollowing(EntityId SettlementId, double Share);
