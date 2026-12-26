// Adapted from Astra Extera (https://github.com/lalmei/astra_extera), src/AstraExtera/Galaxy/SplitMix64.cs.
// Copyright (C) 2026 Leandro G. Almeida. Licensed under the GNU AGPL, version 3 only.

namespace HistoryEngine.Core;

/// <summary>
/// The generator Astra Extera draws its skies from, behind this engine's <see cref="IRng"/>.
/// </summary>
/// <remarks>
/// It exists to replay Astra Extera's draws, so every method consumes exactly what Astra's own does,
/// including where that differs from <see cref="Pcg32"/>: a bounded integer is one unit draw scaled
/// rather than a rejection loop, and a normal draw takes two units rather than twelve. Nothing in the
/// history should use it.
/// </remarks>
public sealed class SplitMixRng : IRng
{
    private const double Epsilon = 4.9406564584124654e-324;

    private ulong _state;

    public ulong Seed { get; }

    public SplitMixRng(ulong seed)
    {
        Seed = seed;
        _state = seed;
    }

    /// <summary>One of Astra's streams: a world seed and the salt that names the stream.</summary>
    public static SplitMixRng Stream(long worldSeed, ulong salt)
    {
        unchecked
        {
            ulong mixed = (ulong)worldSeed ^ (salt * 0x9E3779B97F4A7C15UL);
            return new SplitMixRng(Mix(mixed));
        }
    }

    public ulong NextULong()
    {
        unchecked
        {
            _state += 0x9E3779B97F4A7C15UL;
            return Mix(_state);
        }
    }

    public uint NextUInt() => (uint)(NextULong() >> 32);

    public double NextDouble() => (NextULong() >> 11) * (1.0 / (1UL << 53));

    public double NextDouble(double min, double max) => min + ((max - min) * NextDouble());

    /// <summary>Always draws, even for a certainty: Astra's does.</summary>
    public bool Chance(double probability) => NextDouble() < probability;

    public int NextInt(int maxExclusive) => NextInt(0, maxExclusive);

    public int NextInt(int minInclusive, int maxExclusive)
    {
        int span = maxExclusive - minInclusive;
        return span <= 0 ? minInclusive : minInclusive + (int)(NextDouble() * span);
    }

    /// <summary>A normal draw by Box–Muller, two units a time.</summary>
    public double NextGaussian()
    {
        double u1 = Math.Max(Epsilon, NextDouble());
        double u2 = NextDouble();
        return DetMath.Sqrt(-2.0 * DetSeries.Log(u1)) * DetSeries.Cos(DetSeries.TwoPi * u2);
    }

    public T Pick<T>(IReadOnlyList<T> items) => items[NextInt(items.Count)];

    public T PickWeighted<T>(IReadOnlyList<T> items, Func<T, double> weightOf) =>
        throw new NotSupportedException("Astra Extera makes no weighted draw to replay.");

    public IRng Fork(string purpose, long discriminator = 0) =>
        throw new NotSupportedException("Astra Extera names its streams by salt; use Stream.");

    private static ulong Mix(ulong z)
    {
        unchecked
        {
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            return z ^ (z >> 31);
        }
    }
}
