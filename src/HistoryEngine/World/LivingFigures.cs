using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>
/// Everyone alive, in id order, without walking past everyone who ever was.
/// </summary>
/// <remarks>
/// <para><see cref="WorldState.Figures"/> never forgets anybody, so a pass over it costs more every
/// year of a long history while the number of people it is looking for stays level. This is the
/// same walk with the dead left out: same order, same people, same moment of asking.</para>
///
/// <para><b>Whether somebody is alive is always read from the figure, never from this list.</b>
/// The list only says who is worth asking. A death part-way through a walk is therefore seen by
/// the rest of that walk, exactly as if it checked <see cref="Figure.IsAlive"/> itself, and nothing
/// that ends a life has to remember to report it here.</para>
///
/// <para><b>The dead are dropped between years and at no other time</b>, by the simulator. Walks
/// nest, and a list that shrank under one of them would skip somebody.</para>
///
/// <para><b>And they are kept a generation first</b>, because the most recent holder of a vacant
/// seat is usually dead. <see cref="AndDeadSince"/> walks them too. An ordinary walk passes over
/// them at one comparison each, and there are only ever a generation's worth.</para>
///
/// <para>Not for questions about the whole past. Who first reported a comet may be centuries dead,
/// and that walks the table.</para>
/// </remarks>
public sealed class LivingFigures
{
    /// <summary>How many years the dead stay on the list.</summary>
    /// <remarks>
    /// As long as a seat remembers its last holder, and a year over because work left on the docket
    /// at the turn of a year is resolved in the next one and dated in its own.
    /// </remarks>
    private const int YearsKept = Offices.GraceYears + 1;

    private readonly List<Figure> _figures = new();

    /// <summary>The earliest year of death the list is still complete for.</summary>
    private int _completeSince = int.MinValue;

    /// <summary>How much of the table has been looked at. Everyone past it is new.</summary>
    private int _admitted;

    /// <summary>Takes in whoever has joined the table since last asked.</summary>
    /// <remarks>
    /// From nothing, this rebuilds the list, which is why a restored world needs none saved.
    /// </remarks>
    internal LivingFigures CaughtUpWith(EntityTable<Figure> table)
    {
        for (; _admitted < table.Count; _admitted++) _figures.Add(table[_admitted]);

        return this;
    }

    /// <summary>
    /// Drops those too long dead to be asked about in <paramref name="year"/> or after it.
    /// Only safe while nobody is walking the list.
    /// </summary>
    internal void ForgetTheLongDead(int year)
    {
        int since = year - YearsKept;
        _figures.RemoveAll(figure => figure.DeathYear < since);
        _completeSince = Math.Max(_completeSince, since);
    }

    /// <summary>
    /// Walks those alive when each is reached. Anyone born during the walk is not part of it.
    /// </summary>
    public Enumerator GetEnumerator() => new(_figures, int.MaxValue);

    /// <summary>The same walk, with everyone who died in <paramref name="year"/> or later.</summary>
    public WithLateDead AndDeadSince(int year)
    {
        if (year < _completeSince)
        {
            throw new ArgumentOutOfRangeException(
                nameof(year), year, $"The dead are only kept from {_completeSince}.");
        }

        return new WithLateDead(_figures, year);
    }

    public readonly struct WithLateDead
    {
        private readonly List<Figure> _figures;
        private readonly int _since;

        internal WithLateDead(List<Figure> figures, int since) => (_figures, _since) = (figures, since);

        public Enumerator GetEnumerator() => new(_figures, _since);
    }

    public struct Enumerator
    {
        private readonly List<Figure> _figures;
        private readonly int _count;
        private readonly int _deadSince;
        private int _next;

        internal Enumerator(List<Figure> figures, int deadSince)
        {
            _figures = figures;
            _deadSince = deadSince;
            _count = figures.Count;
            _next = 0;
            Current = null!;
        }

        public Figure Current { get; private set; }

        public bool MoveNext()
        {
            while (_next < _count)
            {
                Figure figure = _figures[_next++];
                if (figure.DeathYear < _deadSince) continue;

                Current = figure;
                return true;
            }

            return false;
        }
    }
}
