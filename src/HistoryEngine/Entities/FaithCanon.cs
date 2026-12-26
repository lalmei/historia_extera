using System.Text.Json.Serialization;

namespace HistoryEngine.Entities;

/// <summary>What an author wrote of a faith, over and above its character.</summary>
/// <remarks>
/// The author's words are printed as they are and never read by the simulation. What the simulation
/// reads is <see cref="Only"/>, <see cref="Priests"/>, <see cref="RulerLeads"/> and the places.
/// </remarks>
public sealed record FaithCanon
{
    public IReadOnlyList<CanonGod> Gods { get; init; } = Array.Empty<CanonGod>();

    public IReadOnlyList<CanonBelief> Beliefs { get; init; } = Array.Empty<CanonBelief>();

    /// <summary>The holy places it has. Null leaves them to the engine; an empty list means none.</summary>
    public IReadOnlyList<CanonPlace>? Places { get; init; }

    /// <summary>The one faith of its people, for as long as there is a people, and of nobody else.</summary>
    public bool Only { get; init; }

    /// <summary>Whether anybody makes serving it their life.</summary>
    public bool Priests { get; init; } = true;

    /// <summary>Whether the ruler is its high priest, so that nobody else is named to it.</summary>
    public bool RulerLeads { get; init; }
}

// A misspelt key is refused rather than dropped in silence. The attribute came with .NET 8.
#if NET8_0_OR_GREATER
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
#endif
public sealed record CanonGod(string Name, string? Title, string? Text);

#if NET8_0_OR_GREATER
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
#endif
public sealed record CanonBelief(string Title, string Text);

/// <param name="Name">What it is called. <c>{town}</c> stands for the town it belongs to.</param>
/// <param name="At">The one town that has it. Null when every town of the people has its own.</param>
/// <param name="Since">When it was made, counted back from the end. Null when it is as old as its town.</param>
/// <param name="Outside">Whether it stands outside the town, on open ground.</param>
#if NET8_0_OR_GREATER
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
#endif
public sealed record CanonPlace(HolySiteKind Kind, string Name, string? At, int? Since, bool Outside, string? Text);
