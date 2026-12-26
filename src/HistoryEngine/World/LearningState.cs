using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// A way of doing something that somebody had to find first.
/// </summary>
/// <remarks>Explicit values: a town's knowledge is saved as their bits.</remarks>
public enum Technique
{
    FieldRotation = 0,
    HeavyPlough = 1,
    Irrigation = 2,
    HorseCollar = 3,
    WaterMill = 4,
    Windmill = 5,
    Compass = 6,
    Accounts = 7,
    Paper = 8,
    Lenses = 9,
    BlastFurnace = 10,
    Printing = 11,
}

/// <summary>Where a technique stands in the whole world.</summary>
public sealed class TechniqueRecord
{
    public TechniqueRecord(Technique technique) => Technique = technique;

    public Technique Technique { get; }

    /// <summary>Every time it was found, lost, or found again, oldest first.</summary>
    public List<TechniqueTurn> Turns { get; } = new();

    /// <summary>How many living towns know it.</summary>
    public int Holders { get; set; }

    /// <summary>The realms it has reached, in the order it did, with the year.</summary>
    public DetMap<EntityId, int> Realms { get; } = new();

    /// <summary>Towns whose shelves hold a treatise on it.</summary>
    public List<EntityId> Written { get; } = new();

    /// <summary>How many years at least one town of the world has known it.</summary>
    public int YearsKnown { get; set; }
}

public enum TechniqueTurnKind
{
    Found = 0,
    Lost = 1,

    /// <summary>Learned again out of a treatise.</summary>
    Restored = 2,

    /// <summary>Thought of a second time, by people who had no book of it.</summary>
    FoundAgain = 3,
}

public sealed record TechniqueTurn(TechniqueTurnKind Kind, int Year, EntityId SettlementId, EntityId FigureId);

/// <summary>What <see cref="WorldFeatures.Learning"/> remembers.</summary>
public sealed class LearningState
{
    /// <summary>What each town knows, one bit for each <see cref="Technique"/>.</summary>
    public DetMap<EntityId, int> Known { get; } = new();

    public List<TechniqueRecord> Records { get; } = new();

    public bool Knows(EntityId town, Technique technique) =>
        (Known.GetOrDefault(town, 0) & (1 << (int)technique)) != 0;

    /// <summary>How much more a town's fields yield for what it knows. One when it knows nothing.</summary>
    public double Land(Settlement town) => Sum(town, Techniques.Land);

    /// <summary>The same for its trade.</summary>
    public double Trade(Settlement town) => Sum(town, Techniques.Trade);

    /// <summary>The same for what its site gives.</summary>
    public double Site(Settlement town) => Sum(town, Techniques.Site);

    /// <summary>What it adds to the share of people who read.</summary>
    public double Reading(Settlement town) => Sum(town, Techniques.Reading) - 1.0;

    private double Sum(Settlement town, double[] worth)
    {
        int known = Known.GetOrDefault(town.Id, 0);
        double sum = 1.0;
        for (int i = 0; known != 0; i++, known >>= 1)
        {
            if ((known & 1) != 0) sum += worth[i];
        }

        return sum;
    }
}
