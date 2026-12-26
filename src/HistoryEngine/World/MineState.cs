using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>What a seam is worked for. Explicit values: part of the export format.</summary>
public enum Metal
{
    Iron = 0,
    Copper = 1,
    Tin = 2,
    Lead = 3,
    Silver = 4,
    Gold = 5,
}

/// <summary>How much metal the rock of a seam holds.</summary>
public enum SeamGrade
{
    Poor = 0,
    Fair = 1,
    Rich = 2,
}

/// <summary>What <see cref="WorldFeatures.Mines"/> remembers.</summary>
public sealed class MineState
{
    /// <summary>What a mining town keeps of its living once nothing comes up any more.</summary>
    private const double Idle = 0.30;

    /// <summary>The most good seams can add over an ordinary mine.</summary>
    private const double Best = 1.35;

    /// <summary>How long the end of its mines is remembered as the reason a town failed.</summary>
    private const int Blamed = 100;

    /// <summary>Every region somebody has mined or found ore in, in id order.</summary>
    public DetMap<EntityId, Deposit> Deposits { get; } = new();

    /// <summary>What a mining town gets from its trade against what an ordinary mine gives.</summary>
    internal double Yield(Settlement town)
    {
        if (town.Specialization != SettlementSpecialization.Mining) return 1.0;
        if (!Deposits.TryGetValue(town.RegionId, out Deposit? deposit)) return 1.0;

        double output = deposit!.Output;
        return output >= 1.0 ? Math.Min(Best, output) : DetMath.Lerp(Idle, 1.0, output);
    }

    /// <summary>Whether a region's ore is gone, as far as anybody knows.</summary>
    internal bool WorkedOut(EntityId region) =>
        Deposits.TryGetValue(region, out Deposit? deposit) && deposit!.WorkedOutYear is not null;

    /// <summary>How much more a realm wants a region where prospectors have already found ore.</summary>
    internal double Promise(EntityId region) =>
        Deposits.TryGetValue(region, out Deposit? deposit)
            ? deposit!.WorkedOutYear is not null ? -10.0 : 0.5
            : 0.0;

    /// <summary>Whether a town that is failing fails because its mines did.</summary>
    internal bool IsToBlame(Settlement town, int year)
    {
        if (!Deposits.TryGetValue(town.RegionId, out Deposit? deposit)) return false;
        return deposit!.WorkedOutYear is int ended && deposit.TownId == town.Id && year - ended <= Blamed;
    }
}

/// <summary>The ore of one region, as far as it has been found.</summary>
public sealed class Deposit
{
    public Deposit(EntityId regionId) => RegionId = regionId;

    public EntityId RegionId { get; }

    /// <summary>In the order they were found.</summary>
    public List<Seam> Seams { get; } = new();

    /// <summary>The last town that worked it, or none while it only has been found.</summary>
    public EntityId TownId { get; internal set; } = EntityId.None;

    /// <summary>The year the last known seam gave out, until another is found.</summary>
    public int? WorkedOutYear { get; internal set; }

    /// <summary>What comes up in a year, an ordinary mine giving one.</summary>
    internal double Output
    {
        get
        {
            double output = 0.0;
            foreach (Seam seam in Seams) output += seam.Output;
            return output;
        }
    }

    /// <summary>Share of everything found here that is still in the ground.</summary>
    internal double Left
    {
        get
        {
            double size = 0.0;
            double left = 0.0;
            foreach (Seam seam in Seams)
            {
                if (seam.GaveOutYear is not null) continue;
                size += seam.Size;
                left += seam.Left;
            }

            return size <= 0.0 ? 0.0 : left / size;
        }
    }
}

/// <summary>One body of ore that can be worked to its end.</summary>
public sealed class Seam
{
    /// <summary>With less than this left, the easy ore is gone and less comes up each year.</summary>
    private const double Easy = 0.35;

    public Metal Metal { get; init; }

    public SeamGrade Grade { get; init; }

    /// <summary>Below the reach of the first shafts.</summary>
    public bool Deep { get; init; }

    /// <summary>What it held, in years of work by one miner.</summary>
    public double Size { get; init; }

    public double Left { get; internal set; }

    public int FoundYear { get; init; }

    /// <summary>The town whose people found it.</summary>
    public EntityId FoundBy { get; init; } = EntityId.None;

    /// <summary>The first year anybody worked it.</summary>
    public int? WorkedFrom { get; internal set; }

    public int? GaveOutYear { get; internal set; }

    /// <summary>The years three quarters, half and a quarter of it were left, as far as it got.</summary>
    public List<int> QuarterYears { get; } = new();

    internal bool IsPrecious => Metal is Metal.Gold or Metal.Silver;

    /// <summary>What it gives in a year, an ordinary seam giving one.</summary>
    internal double Output
    {
        get
        {
            if (GaveOutYear is not null) return 0.0;
            double worth = Grade switch { SeamGrade.Poor => 0.70, SeamGrade.Fair => 0.95, _ => 1.15 };
            if (IsPrecious) worth *= 1.2;
            if (Deep) worth *= 0.9;
            return worth * Math.Min(1.0, Left / (Size * Easy));
        }
    }

    /// <summary>Takes a year's work out of it. True when that was the last of it.</summary>
    internal bool Work(double work, int year)
    {
        WorkedFrom ??= year;

        // As a seam thins out the same hands bring up less, so its last years are long ones.
        Left -= work * Math.Max(0.15, Math.Min(1.0, Left / (Size * Easy)));
        while (QuarterYears.Count < 3 && Left <= Size * (3 - QuarterYears.Count) / 4.0) QuarterYears.Add(year);
        if (Left > Size * 0.03) return false;

        Left = 0.0;
        GaveOutYear = year;
        return true;
    }
}
