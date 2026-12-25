using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What each <see cref="Technique"/> needs, gives and is called.</summary>
public static class Techniques
{
    public static readonly Technique[] All = Enum.GetValues<Technique>();

    // One number for each technique, in their order. A town that knows them all feeds about a quarter more
    // people from the same fields, which takes a world most of a thousand years.
    internal static readonly double[] Land = { 0.07, 0.06, 0.07, 0.04, 0.03, 0.03, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00 };
    internal static readonly double[] Trade = { 0.00, 0.00, 0.00, 0.03, 0.03, 0.02, 0.07, 0.06, 0.02, 0.01, 0.02, 0.02 };
    internal static readonly double[] Site = { 0.00, 0.00, 0.00, 0.00, 0.02, 0.00, 0.02, 0.00, 0.00, 0.00, 0.12, 0.00 };
    internal static readonly double[] Reading = { 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.00, 0.01, 0.02, 0.01, 0.00, 0.05 };

    /// <summary>How readily each is thought of. The late ones need a world that already knows much.</summary>
    internal static readonly double[] Ease = { 1.6, 1.0, 1.4, 1.0, 1.0, 0.7, 0.6, 0.7, 0.6, 0.4, 0.4, 0.5 };

    /// <summary>What has to be known in the same town first.</summary>
    internal static Technique? Before(Technique technique) => technique switch
    {
        Technique.Windmill => Technique.WaterMill,
        Technique.BlastFurnace => Technique.WaterMill,
        Technique.Printing => Technique.Paper,
        _ => null,
    };

    /// <summary>Whether the ground a town stands on has any use for it.</summary>
    internal static bool Suits(Technique technique, Region region) => technique switch
    {
        Technique.HeavyPlough => region.Rainfall >= 0.45 && region.Temperature < 18.0,
        Technique.Irrigation => region.Rainfall < 0.5 && region.RiverAccess > 0.0,
        Technique.WaterMill => region.HasRiver,
        Technique.Windmill => region.IsCoastal || region.Ruggedness < 0.25,
        Technique.Compass => region.IsCoastal,
        Technique.BlastFurnace => region.OreRichness >= SettlementOre,
        _ => true,
    };

    private const double SettlementOre = Specializations.OreThreshold;

    /// <summary>Its name inside a sentence.</summary>
    public static string Label(Technique technique) => technique switch
    {
        Technique.FieldRotation => "the rotation of fields",
        Technique.HeavyPlough => "the heavy plough",
        Technique.Irrigation => "irrigation by canals",
        Technique.HorseCollar => "the horse collar",
        Technique.WaterMill => "the water mill",
        Technique.Windmill => "the windmill",
        Technique.Compass => "the compass",
        Technique.Accounts => "double-entry accounts",
        Technique.Paper => "the making of paper",
        Technique.Lenses => "the grinding of lenses",
        Technique.BlastFurnace => "the blast furnace",
        _ => "printing",
    };
}
