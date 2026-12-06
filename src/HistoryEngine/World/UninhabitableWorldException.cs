namespace HistoryEngine.World;

/// <summary>
/// A world was generated that nobody could have a history on: no land, or none habitable enough
/// to seat the civilizations asked for (#350).
/// </summary>
/// <remarks>
/// Thrown at world creation rather than reported as a shortfall, because the alternative is a
/// run that simulates every year of an empty planet and hands it over as ready. The message
/// names the seed or terrain source and what to change, so a caller can show it as it stands.
/// </remarks>
public sealed class UninhabitableWorldException : InvalidOperationException
{
    public UninhabitableWorldException(string message)
        : base(message)
    {
    }
}
