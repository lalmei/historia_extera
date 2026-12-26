using System.Globalization;
using HistoryEngine.Core;

namespace HistoryEngine.Events;

/// <summary>Where systems write history.</summary>
public interface IChronicle
{
    int Count { get; }

    /// <summary>
    /// Declares which step is now running, so events written in it can be dated.
    /// </summary>
    /// <remarks>
    /// Called by the simulator, never by a system. It is what lets <see cref="Record"/> keep the
    /// signature several hundred call sites already use while events gain a day: a system says what
    /// happened and in which year, and the step it is running in says when within that year. The
    /// alternative — threading a <see cref="Stamp"/> through every recording call — would make the
    /// day a parameter that every caller has to get right, when only one caller in the engine
    /// actually knows it.
    /// </remarks>
    void OpenStep(Stamp now);

    /// <summary>Declares which system is writing, for the ordering <see cref="CloseStep"/> applies.</summary>
    void EnterSystem(int index);

    /// <summary>
    /// Dates what is written next, within the open step.
    /// </summary>
    /// <remarks>
    /// For scheduled work, which is the one thing in the engine that knows a finer day than the step
    /// it is resolved in: an episode due on day 40 is noticed at the step that opens on day 90 and
    /// is still recorded as having happened on day 40. The step is not reopened, so the entry sorts
    /// with the step that resolved it — ahead of that step's own events, which is where a day of 40
    /// belongs among a step's worth of 90s.
    /// </remarks>
    void StampAt(Stamp when);

    /// <summary>
    /// Ends the step, putting the events it wrote into stamp order.
    /// </summary>
    /// <remarks>
    /// The second of the two rules that keep the log readable in order once events carry days. The
    /// first is a discipline — a system stamps only inside the step it is running in — and this is
    /// its enforcement: system order and the calendar are allowed to disagree within a step, and
    /// the step is what reconciles them.
    /// </remarks>
    void CloseStep();

    /// <param name="significance">
    /// Whether this is history or a vital record. Defaults to <see cref="Significance.Notable"/>,
    /// which is what all but the sites writing births, deaths, marriages, appointments,
    /// trades and quiet border claims want; see <see cref="Significance"/> for why the caller
    /// is what decides.
    /// </param>
    HistoryEvent Record(
        int year,
        EventKind kind,
        EntityId subject,
        EntityId obj = default,
        EntityId location = default,
        IReadOnlyList<EntityId>? extra = null,
        DetMap<string, string>? data = null,
        Significance significance = Significance.Notable);
}

/// <summary>
/// The append-only event log for one run.
/// </summary>
/// <remarks>
/// Ids are assigned sequentially on append, so an event's id encodes its position in the
/// log. That makes the export's indices plain integer arrays into the event list rather than
/// lookups, which is what keeps the viewer's entity pages instant at fifty thousand events.
///
/// <para>Append-only is a real constraint, not just a description: no system may revise or
/// delete an event once written. If a war's outcome is not known until it ends, the ending
/// is a new event, not an edit to the declaration. Otherwise the log stops being a record of
/// what happened and becomes a mutable summary of current state.</para>
/// </remarks>
public sealed class Chronicle : IChronicle
{
    private readonly List<HistoryEvent> _events = new();

    public int Count => _events.Count;

    public IReadOnlyList<HistoryEvent> Events => _events;

    /// <summary>Which system wrote each event, parallel to <see cref="_events"/>.</summary>
    /// <remarks>
    /// Beside the log rather than on <see cref="HistoryEvent"/>, because it is bookkeeping for one
    /// sort and not a fact about the event. Nothing outside this class asks which system wrote
    /// something, and putting it on the record would export it and invite something to.
    /// </remarks>
    private readonly List<int> _writers = new();

    /// <summary>Where in the log the open step began.</summary>
    private int _stepStart;

    private int _writer;

    /// <summary>The step currently running, or the opening of year zero before one has been.</summary>
    /// <remarks>
    /// Not part of the world's state and never exported: it is scaffolding for the writer, and a
    /// run that resumed mid-year would set it from the step it resumed into rather than restore it.
    /// </remarks>
    public Stamp Now { get; private set; }

    public void OpenStep(Stamp now)
    {
        Now = now;
        _stepStart = _events.Count;
        _writer = 0;
    }

    public void EnterSystem(int index) => _writer = index;

    public void StampAt(Stamp when) => Now = when;

    /// <summary>
    /// Sorts the step's own events into <c>(day, system index, sequence)</c> order.
    /// </summary>
    /// <remarks>
    /// <para><b>Sorted in place rather than buffered and flushed</b>, which is the one place this
    /// departs from the shape the design sketched, and it departs for a reason the design did not
    /// have in front of it: <see cref="World.Tomes"/> reads the log <em>during</em> a step to write
    /// a settlement's annals. Holding a step's events back until it ended would hide the year's own
    /// entries from the tome being written in it, which is a change of history rather than of
    /// plumbing. Appending as before and reordering afterwards leaves every mid-step read seeing
    /// exactly what it sees today.</para>
    ///
    /// <para><b>Reassigning ids is safe, and is the reason the design checked.</b> An event's id
    /// encodes its position in the log and nothing else — nothing in the engine stores one on an
    /// entity, a tome's passages carry entity ids — so a reordering within a step keeps the
    /// property the export depends on rather than breaking a reference.</para>
    ///
    /// <para>Sequence is the last term of the key, so the order is total and an unstable sort
    /// cannot express an opinion. Two events of the same day written by the same system come out in
    /// the order they were written, which is what makes this a no-op for a step in which nothing
    /// claimed a day — every step in the engine today.</para>
    /// </remarks>
    public void CloseStep()
    {
        int count = _events.Count - _stepStart;
        if (count < 2) return;

        var order = new int[count];
        for (int i = 0; i < count; i++) order[i] = _stepStart + i;

        Array.Sort(order, (left, right) =>
        {
            // The whole stamp, not the day. A step's own writing all shares its year, so the day
            // alone was enough until scheduled work started resolving in it: an entry due on the
            // last day of one year comes off the queue in the first step of the next and is dated
            // when it happened, so a step can hold two years at once and 281 must not sort after 0.
            int byStamp = _events[left].At.CompareTo(_events[right].At);
            if (byStamp != 0) return byStamp;

            int byWriter = _writers[left].CompareTo(_writers[right]);
            return byWriter != 0 ? byWriter : left.CompareTo(right);
        });

        var sorted = new HistoryEvent[count];
        var writers = new int[count];

        for (int i = 0; i < count; i++)
        {
            sorted[i] = _events[order[i]] with { Id = _stepStart + i };
            writers[i] = _writers[order[i]];
        }

        for (int i = 0; i < count; i++)
        {
            _events[_stepStart + i] = sorted[i];
            _writers[_stepStart + i] = writers[i];
        }
    }

    public HistoryEvent Record(
        int year,
        EventKind kind,
        EntityId subject,
        EntityId obj = default,
        EntityId location = default,
        IReadOnlyList<EntityId>? extra = null,
        DetMap<string, string>? data = null,
        Significance significance = Significance.Notable)
    {
        var entry = new HistoryEvent(
            Id: _events.Count,
            Year: year,
            Kind: kind,
            Subject: subject,
            Object: obj,
            Location: location,
            Extra: extra,
            Data: data)
        {
            Significance = significance,

            // The open step dates the event, but only where the caller is writing about the year it
            // is standing in. A year named that is not the open one is the world being built before
            // any step has run, or a system reaching outside the step it belongs to — and neither
            // has a day to offer, so both get the opening of the year they named rather than a day
            // borrowed from a different one.
            Day = Now.Year == year ? Now.Day : 0,
        };

        _events.Add(entry);
        _writers.Add(_writer);
        return entry;
    }

    /// <summary>Puts back an entry read from an earlier part of the same history.</summary>
    /// <remarks>
    /// Which system wrote it is not restored, because it only ever settled the order within a step
    /// and every step being restored is closed.
    /// </remarks>
    internal void Restore(HistoryEvent entry)
    {
        if (entry.Id != _events.Count)
        {
            throw new InvalidDataException(
                $"Event {entry.Id} was read where event {_events.Count} belongs.");
        }

        _events.Add(entry);
        _writers.Add(0);
    }

    /// <summary>
    /// Puts entries that were kept apart during the run where their dates belong, after those of the same day.
    /// </summary>
    /// <remarks>
    /// For what is told of the world without being part of what its systems read. An entry's id chooses
    /// between two wordings of a line, and the books written in the world quote those lines, so entries
    /// recorded as they happened would change what the books say. Every later entry gets a new id; see
    /// <see cref="IdNow"/>.
    /// </remarks>
    /// <param name="apart">In the order of their dates.</param>
    internal void Weave(IReadOnlyList<HistoryEvent> apart)
    {
        if (apart.Count == 0) return;
        if (_woven.Count > 0) throw new InvalidOperationException("The chronicle has been completed already.");

        var all = new List<HistoryEvent>(_events.Count + apart.Count);
        int next = 0;
        foreach (HistoryEvent entry in _events)
        {
            while (next < apart.Count && apart[next].At.CompareTo(entry.At) < 0) Add(apart[next++]);
            all.Add(entry with { Id = all.Count });
        }

        while (next < apart.Count) Add(apart[next++]);

        _events.Clear();
        _events.AddRange(all);
        _writers.Clear();
        _writers.AddRange(new int[all.Count]);
        _stepStart = all.Count;

        void Add(HistoryEvent entry)
        {
            _woven.Add(all.Count - _woven.Count);
            all.Add(entry with { Id = all.Count });
        }
    }

    /// <summary>For each woven entry, how many recorded ones come before it.</summary>
    private readonly List<int> _woven = new();

    /// <summary>The id an entry has now, given the one it had while the world was simulated.</summary>
    internal int IdNow(int id)
    {
        int low = 0, high = _woven.Count;
        while (low < high)
        {
            int middle = (low + high) / 2;
            if (_woven[middle] <= id) low = middle + 1;
            else high = middle;
        }

        return id + low;
    }

    /// <summary>
    /// A span of years as a finished phrase, already pluralised.
    /// </summary>
    /// <remarks>
    /// Pluralised at the point the payload is built, because the template grammar has optional
    /// segments but deliberately no conditionals — and "a child of 1 years" is not reason enough
    /// to give it any. Templates must take the result as the whole clause: <c>{data:years}</c>,
    /// never <c>{data:years} years</c>. The same rule covers <c>since</c> and <c>stood</c>.
    /// </remarks>
    public static string Years(int count) =>
        count == 1 ? "1 year" : count.ToString(CultureInfo.InvariantCulture) + " years";

    /// <summary>Convenience for building a small display payload without ceremony at call sites.</summary>
    public static DetMap<string, string> Data(params (string Key, string Value)[] pairs)
    {
        var map = new DetMap<string, string>();
        foreach ((string key, string value) in pairs)
        {
            map[key] = value;
        }

        return map;
    }
}
