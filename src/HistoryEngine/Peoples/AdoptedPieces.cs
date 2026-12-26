using System.Text.Json;
using System.Text.Json.Serialization;

namespace HistoryEngine.Peoples;

/// <summary>
/// Pieces of a generated world its author made their own: one file of <c>adopted/</c>.
/// </summary>
/// <remarks>
/// The viewer writes these. Facts are the same facts a history holds and are locked the same way; an
/// alliance has no fact of its own and comes back as an instruction.
/// </remarks>
public sealed record AdoptedPieces
{
    public const string FolderName = "adopted";

    /// <summary>For the author: which world it was taken from. Never read by the simulation.</summary>
    public string? Source { get; init; }

    /// <summary>Facts by the id of the people they belong to.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<AuthoredFact>> Facts { get; init; } =
        new Dictionary<string, IReadOnlyList<AuthoredFact>>();

    public IReadOnlyList<AuthoredInstruction> Schedule { get; init; } = Array.Empty<AuthoredInstruction>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}
