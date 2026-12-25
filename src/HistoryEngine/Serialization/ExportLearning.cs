using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Techniques found, taught, written down and lost.</summary>
public sealed record ExportLearning(IReadOnlyList<ExportTechnique> Techniques)
{
    internal static ExportLearning? Of(WorldState world) =>
        world.Features.Learning is not { } state
            ? null
            : new ExportLearning(state.Records
                .Where(record => record.Turns.Count > 0)
                .Select(record => new ExportTechnique(
                    record.Technique,
                    record.Turns
                        .Select(turn => new ExportTechniqueTurn(
                            turn.Kind, turn.Year, turn.SettlementId, turn.FigureId.IsNone ? null : turn.FigureId))
                        .ToArray(),
                    record.Realms.Select(realm => new ExportTechniqueRealm(realm.Key, realm.Value)).ToArray(),
                    state.Known.Where(town => (town.Value & (1 << (int)record.Technique)) != 0)
                        .Select(town => town.Key).ToArray(),
                    record.Written.ToArray()))
                .ToArray());
}

/// <param name="Turns">Every time it was found, lost or found again, oldest first.</param>
/// <param name="Realms">When it first reached a town of each realm.</param>
/// <param name="HeldBy">The towns that know it in the last year.</param>
/// <param name="WrittenAt">The towns whose shelves hold a treatise on it in the last year.</param>
public sealed record ExportTechnique(
    Technique Technique,
    IReadOnlyList<ExportTechniqueTurn> Turns,
    IReadOnlyList<ExportTechniqueRealm> Realms,
    IReadOnlyList<EntityId> HeldBy,
    IReadOnlyList<EntityId> WrittenAt);

public sealed record ExportTechniqueTurn(TechniqueTurnKind Kind, int Year, EntityId SettlementId, EntityId? FigureId);

public sealed record ExportTechniqueRealm(EntityId CivilizationId, int Year);
