using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Peoples;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Runs the tick loop.
/// </summary>
/// <remarks>
/// <para><b>Strictly sequential, deliberately.</b> There is no parallelism in the tick loop and
/// there should not be: the cost of making a parallel simulation deterministic — collecting
/// per-thread results and applying them in a fixed order — exceeds the benefit at this scale,
/// where a few centuries across a dozen civilizations runs in well under a second. If a future
/// milestone genuinely needs it, the pattern is collect-then-apply, never parallel mutation.</para>
///
/// <para><b>System order is part of the determinism contract.</b> <see cref="SystemOrder"/> is
/// folded into the run's identity, because swapping two systems changes the resulting history
/// exactly as much as changing the seed does — population growth before promotion produces a
/// different chronicle than promotion before growth.</para>
///
/// <para><b>The year is stepped in seasons, and most systems run in the first of them.</b> An
/// <see cref="Cadence.Annual"/> system ticks in the opening season and not the others, which is
/// exactly what it did when the year was one step: it sees the world in the order it always saw it
/// and cannot tell that three more steps follow. That is what lets systems be re-phased one at a
/// time, each with its own readable calibration, instead of in one change that moves everything.</para>
///
/// <para>An <see cref="Cadence.Episodic"/> system is never reached by this loop at all — it is
/// woken by the docket, so a system with nothing scheduled costs nothing. Nothing here iterates
/// days, and nothing ever should.</para>
/// </remarks>
public sealed class Simulator
{
    private readonly IReadOnlyList<ISystem> _systems;

    /// <summary>
    /// Who answers for each kind of scheduled work, indexed by the kind itself.
    /// </summary>
    /// <remarks>
    /// An array rather than a dictionary, and not only to satisfy the determinism guard that
    /// rejects one. <see cref="DocketKind"/> is a small dense enum whose values are already fixed
    /// and numbered because they are part of the docket's ordering key — so the kind <em>is</em> an
    /// index, and a hash lookup would be a slower way of reaching the same slot through a structure
    /// with an iteration order nobody should ever be tempted to walk.
    /// </remarks>
    private readonly (IEpisodic? Handler, int Index)[] _episodic;

    public Simulator(IReadOnlyList<ISystem>? systems = null)
    {
        _systems = systems ?? DefaultSystems();

        int kinds = 0;
        foreach (DocketKind kind in Enum.GetValues<DocketKind>())
        {
            kinds = Math.Max(kinds, (int)kind + 1);
        }

        _episodic = new (IEpisodic?, int)[kinds];

        for (int i = 0; i < _systems.Count; i++)
        {
            ISystem system = _systems[i];

            if (system is IEpisodic episodic)
            {
                if (episodic.Handles.Count == 0)
                {
                    throw new InvalidOperationException(
                        $"System '{system.Name}' answers for scheduled work but names no kind.");
                }

                foreach (DocketKind kind in episodic.Handles)
                {
                    if (kind == DocketKind.None)
                    {
                        throw new InvalidOperationException(
                            $"System '{system.Name}' claims DocketKind.None, which is the absence "
                            + "of an entry and never a claim on one.");
                    }

                    if (_episodic[(int)kind].Handler is IEpisodic held)
                    {
                        throw new InvalidOperationException(
                            $"Systems '{((ISystem)held).Name}' and '{system.Name}' both answer for "
                            + $"{kind}. One kind has one owner, or which of them resolves an entry "
                            + "depends on the order they were listed in.");
                    }

                    _episodic[(int)kind] = (episodic, i);
                }
            }
            else if (system.Cadence == Cadence.Episodic)
            {
                // Nothing would ever run it: the clock skips an episodic system by definition, and
                // without a declared kind the docket cannot wake it either.
                throw new InvalidOperationException(
                    $"System '{system.Name}' is Episodic but implements no IEpisodic, so nothing "
                    + "would ever run it.");
            }
        }
    }

    /// <summary>
    /// The system order as of the persistent trade-route model.
    /// </summary>
    /// <remarks>
    /// <para>The crown settles first: each realm's fortunes fade by a year and the values it will
    /// be governed by are fixed before any system reads them, so every judgement made within one
    /// year is made against the same ruler in the same mood.</para>
    ///
    /// <para>Then the chain reads causally within each year: populations change against the harvest,
    /// pestilence and the land itself take their share of what is left, that changes what
    /// settlements are, a settlement that has outgrown a hamlet acquires a character, pressure
    /// drives expansion, expansion moves borders, faiths travel across the borders as they now
    /// stand, neighbours judge each other by both, the wars that follow from that are fought,
    /// trade links respond to the resulting peace or war, personal hazards and biological mortality
    /// take their turns, thrones left empty by those deaths are filled, the houses go
    /// on, and what the year's survivors made is written down.</para>
    ///
    /// <para>Plague and disaster follow population rather than preceding it, so a year's growth
    /// is applied to a settlement before the year's mortality takes from it — the other order
    /// lets a town regrow inside the same tick that emptied it, and the plague reads as half the
    /// size it was. They precede the lifecycle so that a settlement gutted this year is judged
    /// this year, which is what makes a plague able to finish a place.</para>
    ///
    /// <para>Religion sits between expansion and diplomacy for the same reason diplomacy sits
    /// after expansion: an opinion should be formed about the frontier and the faith that exist
    /// now, not last year's. It also means a province taken in a spring campaign is judged by its
    /// new owner's faith in the same year it changed hands.</para>
    ///
    /// <para>Artifacts run last, after the houses: a crown made in the reign of a ruler crowned
    /// this spring belongs to them and not to whoever the year opened with.</para>
    ///
    /// <para>Ranks follow the offices, because the marshal's seat is the top of the ladder and the
    /// army has to count the establishment against a court that has already made its appointment —
    /// the other order gives a realm two commanders in the year it seats one. They follow the war
    /// by a long way for the reason the whole model exists: renown earned at a battle in the summer
    /// is a qualification by the autumn.</para>
    ///
    /// <para>Specialization sits after lifecycle so a settlement promoted this year can acquire its
    /// character in the same year, and the two events read consecutively in the chronicle. It
    /// therefore feeds capacity from the following year onward, which avoids a same-year dependency
    /// loop between what a settlement is and how many people it supports.</para>
    ///
    /// <para>Diplomacy follows expansion so that an opinion is formed about the frontier that
    /// exists rather than last year's, and war follows diplomacy so a war declared this spring is
    /// fought this summer instead of waiting a year for anything to happen.</para>
    ///
    /// <para>Trade routes follow war so a corridor opens or closes against the peace that actually
    /// survives the year's campaigning, and artifacts run later so books can use that route in the
    /// year it is established.</para>
    ///
    /// <para><c>cultural-drift</c> runs after all of those — diplomacy, war, trade and religion —
    /// because it reads the relations, wars, and faiths the year has just left in place, and moves a
    /// people's baseline a little against them. It is the counterpart to <c>crown</c> at the other
    /// end of the year: crown reads the baseline first and settles what the realm is governed by;
    /// drift writes the baseline last, for next year's crown to read. Like crown it draws no random
    /// numbers, and like crown it is a slow yearly accumulator with no reason to want a season.</para>
    ///
    /// <para><c>grades</c> sits between <c>ranks</c> and <c>artifacts</c>, and both edges are
    /// load-bearing. After the offices, because a mastery seat filled this spring belongs to a man
    /// who is already a master and his company's shops must be counted with him in one of them.
    /// Before the artifacts, because a maker named on an object has to be a master, so a man
    /// admitted this year can sign a thing made this year — a work is credited to the standing its
    /// maker held when he made it.</para>
    ///
    /// <para>The figure-lifecycle, succession and household sequence is the tightest coupling in
    /// the list, and war leans on the same property. Deaths must precede succession or a realm
    /// spends a year without a ruler for no
    /// reason the chronicle can explain — which is as true of a king killed at a siege as of one
    /// who died in bed — and succession must precede the houses or a new king's brothers are still
    /// ranked as heirs on the day he is crowned, and marry accordingly.</para>
    ///
    /// <para><b>Those springs now exist.</b> Several systems are described above as if the year had
    /// parts — "a war declared this spring is fought this summer", "a province taken in a spring
    /// campaign" — and they were written down before there was a calendar to say it with.
    /// <c>war</c> and <c>expansion</c> have their seasons, landed one at a time because each
    /// re-phasing changes every history in the world and moving several at once would present one
    /// fingerprint change with several calibrations inside it.</para>
    ///
    /// <para><b><c>crown</c> was listed with them and should not have been.</b> It fades a realm's
    /// memory by a year and settles the values that memory produces — a slow accumulator, which is
    /// the case the three-tier argument explicitly reserves for the year: dividing a yearly fade
    /// into four gives the same answer through four times the arithmetic and buys no decision that
    /// a season could inform. "A crown made in the reign of a ruler crowned this spring" is a claim
    /// about <c>artifacts</c> running after the houses, and it is already true of the ordering
    /// without <c>crown</c> itself having a season. It stays annual on purpose.</para>
    /// </remarks>
    public static IReadOnlyList<ISystem> DefaultSystems() => new ISystem[]
    {
        new CrownSystem(),
        new PopulationSystem(),
        new PlagueSystem(),
        new DisasterSystem(),
        new SettlementLifecycleSystem(),
        new SpecializationSystem(),
        new ExpansionSystem(),
        new ReligionSystem(),
        new DiplomacySystem(),
        new WarSystem(),
        new UnrestSystem(),
        new TradeRouteSystem(),
        new CulturalDriftSystem(),
        new TravelSystem(),
        new HardshipSystem(),
        new FigureIncidentSystem(),
        new FigureLifecycleSystem(),
        new SuccessionSystem(),
        new HouseholdSystem(),
        new OfficeSystem(),
        new MilitarySystem(),
        new CraftSystem(),
        new ArtifactSystem(),
    };

    /// <summary>The systems of one world: the usual ones, and those of the features it was asked to have.</summary>
    /// <remarks>
    /// <para>A world without features gets <see cref="DefaultSystems"/> and nothing else, so its order hash is
    /// the one it always had.</para>
    /// <para>The climate of the year comes before the harvest that reads it. Land, seams and herds follow, so
    /// that people are counted against what the land can give this year. A heresy grows after the faiths have
    /// spread, a vassal is made after neighbours have judged each other, a hidden group stirs a town before it is
    /// asked whether it rises, and markets read the routes as the year left them.</para>
    /// </remarks>
    public static IReadOnlyList<ISystem> SystemsFor(WorldConfig config)
    {
        WorldFeatures on = config.Features;
        if ((on & ~FeatureNames.ReadOnly) == WorldFeatures.None) return DefaultSystems();

        var systems = new List<ISystem>();
        foreach (ISystem system in DefaultSystems())
        {
            systems.Add(system);
            switch (system)
            {
                case CrownSystem:
                    if (on.HasFlag(WorldFeatures.Climate)) systems.Add(new ClimateSystem());
                    if (on.HasFlag(WorldFeatures.Land)) systems.Add(new LandSystem());
                    if (on.HasFlag(WorldFeatures.Mines)) systems.Add(new MineSystem());
                    if (on.HasFlag(WorldFeatures.Herds)) systems.Add(new HerdSystem());
                    if (on.HasFlag(WorldFeatures.Nomads)) systems.Add(new NomadSystem());
                    if (on.HasFlag(WorldFeatures.Hordes) && on.HasFlag(WorldFeatures.Nomads)) systems.Add(new HordeSystem());
                    break;
                case DisasterSystem:
                    if (on.HasFlag(WorldFeatures.TownFires)) systems.Add(new TownFireSystem());
                    if (on.HasFlag(WorldFeatures.HardSeasons)) systems.Add(new HardSeasonSystem());
                    break;
                case ReligionSystem:
                    if (on.HasFlag(WorldFeatures.Heresies)) systems.Add(new HeresySystem());
                    break;
                case DiplomacySystem:
                    if (on.HasFlag(WorldFeatures.Vassals)) systems.Add(new VassalSystem());
                    break;
                case WarSystem:
                    if (on.HasFlag(WorldFeatures.Plots)) systems.Add(new PlotSystem());
                    break;
                case TradeRouteSystem:
                    if (on.HasFlag(WorldFeatures.Markets)) systems.Add(new MarketSystem());
                    break;
                case CulturalDriftSystem:
                    if (on.HasFlag(WorldFeatures.Learning)) systems.Add(new LearningSystem());
                    break;
                case CraftSystem:
                    if (on.HasFlag(WorldFeatures.WorkingLives)) systems.Add(new WorkingLifeSystem());
                    break;
            }
        }

        return systems;
    }

    public IReadOnlyList<ISystem> Systems => _systems;

    /// <summary>The system names in execution order. Contributes to a run's identity.</summary>
    public IReadOnlyList<string> SystemOrder
    {
        get
        {
            var names = new string[_systems.Count];
            for (int i = 0; i < _systems.Count; i++) names[i] = _systems[i].Name;
            return names;
        }
    }

    /// <summary>
    /// A stable hash of the system list, its order, and how often each of them runs.
    /// </summary>
    /// <remarks>
    /// <para><b>Cadence belongs in here alongside the name.</b> This hash exists because reordering
    /// two systems changes the history as much as changing the seed does, and changing a system's
    /// cadence does exactly the same thing — a war system rolling four times a year is not the same
    /// engine as one rolling once, whatever the list order says.</para>
    ///
    /// <para>Folded in only when a system is not <see cref="Cadence.Annual"/>, following
    /// <see cref="World.WorldConfig.ConfigHash"/>'s precedent. Annual was the original implicit
    /// cadence, so omitting that default preserves earlier identities while every seasonal or
    /// episodic cadence remains explicit in the hash.</para>
    /// </remarks>
    public string SystemOrderHash
    {
        get
        {
            ulong hash = Hash.OfString("systems");
            for (int i = 0; i < _systems.Count; i++)
            {
                hash = Hash.Combine(hash, Hash.OfString(_systems[i].Name));

                Cadence cadence = _systems[i].Cadence;
                if (cadence != Cadence.Annual)
                {
                    // The member's name rather than its number, so that renumbering the enum
                    // cannot silently move every hash, and so a fingerprint that changed can be
                    // grepped for.
                    hash = Hash.Combine(hash, Hash.OfString(cadence.ToString()));
                }
            }

            return hash.ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
        }
    }

    /// <summary>Simulates from the world's current year through to the configured end.</summary>
    public void Run(WorldState world, Action<int, int>? onYear = null)
    {
        for (int year = world.Year; year <= world.EndYear; year++)
        {
            Tick(world, year);
            onYear?.Invoke(year, world.EndYear);
        }
    }

    /// <summary>
    /// Simulates to the configured end, or until told to stop, showing the world after each year.
    /// </summary>
    /// <remarks>
    /// Stopping is only possible between years, and shortens the run rather than breaking it: what
    /// is left is the history a run of that length would have produced, and can be continued like
    /// any other.
    /// </remarks>
    /// <param name="keepGoing">
    /// Reads the world and answers whether to simulate another year. It must change nothing.
    /// </param>
    public void Run(WorldState world, Func<WorldState, bool> keepGoing)
    {
        for (int year = world.Year; year <= world.EndYear; year++)
        {
            Tick(world, year);
            if (!keepGoing(world)) world.EndIn(year);
        }
    }

    /// <summary>
    /// Advances by <paramref name="years"/>.
    /// </summary>
    /// <remarks>
    /// Exists so tests can assert that a run split across two calls produces the same history as
    /// one continuous run — the strongest determinism test available, since any state that has
    /// leaked outside <see cref="WorldState"/> shows up as a divergence.
    /// </remarks>
    public void Advance(WorldState world, int years)
    {
        int last = Math.Min(world.Year + years - 1, world.EndYear);
        for (int year = world.Year; year <= last; year++)
        {
            Tick(world, year);
        }
    }

    /// <summary>
    /// Whether a system of this cadence runs in this season of the year.
    /// </summary>
    /// <remarks>
    /// <para><b>An annual system runs in the opening season and not the others</b>, which is what
    /// makes the whole re-phasing safe to land one system at a time: an annual system sees the
    /// world in the order it always saw it, at the step it always ran in, and cannot tell that
    /// three more steps happen after it.</para>
    ///
    /// <para>A closing system is the mirror image: once a year, in the last season, so what it
    /// reads is the year as the seasonal systems left it.</para>
    ///
    /// <para>An episodic system is never run by the clock at all. It is woken by the docket, and a
    /// system with nothing scheduled costs nothing — the property that makes the day affordable
    /// without ever being iterated.</para>
    /// </remarks>
    private static bool RunsIn(Cadence cadence, int season, int seasons) => cadence switch
    {
        Cadence.Annual => season == 0,
        Cadence.Seasonal => true,
        Cadence.Closing => season == seasons - 1,
        _ => false,
    };

    /// <summary>
    /// Hands every entry that has fallen due to whoever answers for its kind.
    /// </summary>
    /// <remarks>
    /// <para>Drained in the docket's own order, which is a total order over
    /// <c>(absolute day, kind, subject, sequence)</c> — so what resolves first is a property of what
    /// was scheduled and never of which system asked. That is the whole reason this loop is here
    /// rather than in the systems.</para>
    ///
    /// <para>An entry whose kind nobody owns throws rather than being dropped. A silently discarded
    /// entry is a siege that never lifts or a party that never arrives, and it would present as a
    /// war that would not end — a long way from the line that caused it.</para>
    ///
    /// <para>Each entry is stamped at its own due day and attributed to its handler's place in the
    /// system order, so the step's sort puts it where it belongs among that step's own writing.</para>
    /// </remarks>
    private void ResolveDue(WorldState world, Stamp now)
    {
        while (world.Docket.TryTakeDue(now, out DocketEntry entry))
        {
            (IEpisodic? handler, int index) = _episodic[(int)entry.Kind];

            if (handler is null)
            {
                throw new InvalidOperationException(
                    $"Nothing answers for {entry.Kind}, but an entry of it came due at {entry.Due}.");
            }

            world.Chronicle.EnterSystem(index);
            world.Chronicle.StampAt(entry.Due);

            handler.Resolve(world, entry, now);
        }

        // Back to the step's own day, so a system that writes after this is dated by the clock
        // rather than by whatever happened to be last off the queue.
        world.Chronicle.StampAt(now);
    }

    private void Tick(WorldState world, int year)
    {
        Calendar calendar = world.Config.Calendar;

        // Between years nobody is part-way through a walk of the living, so the list can shrink.
        world.LivingFigures.ForgetTheLongDead(year);

        for (int season = 0; season < calendar.SeasonsPerYear; season++)
        {
            // The step's day is the season's first, because a system ticking a season acts across
            // it rather than on a particular morning of it. A system that earns a finer date says
            // so by scheduling on the docket, which is the only thing in the engine that names a
            // day the clock did not.
            Stamp now = new Stamp(year, season * calendar.DaysPerSeason);
            world.Now = now;

            // The chronicle is told the same thing the systems are, so an event carries the step it
            // was written in without every recording call having to name one. See OpenStep.
            world.Chronicle.OpenStep(now);

            // A people written down as appearing this year is here before anything acts on it. Not a
            // system: a world without authored peoples has none to declare in its order.
            if (season == 0 && year > world.StartYear) world.Peoples?.Open(world, year);

            // Then what is written of this year, so the systems act on a world where it is true.
            if (season == 0) world.History?.Open(world, year);

            // Those who live where no realm does. Not a system either, for the same reason, and it only reads
            // what the others do.
            if (season == 0) world.Peoples?.Early?.Live(year);

            // Work that fell due since the last step is resolved before this one's systems run.
            // It already happened — the docket only hands back what is owed at or before now — so
            // the systems should see a world it has been applied to rather than one it is about to
            // be.
            ResolveDue(world, now);

            for (int i = 0; i < _systems.Count; i++)
            {
                if (!RunsIn(_systems[i].Cadence, season, calendar.SeasonsPerYear)) continue;

                world.Chronicle.EnterSystem(i);
                _systems[i].Tick(world, now);
            }

            if (season == calendar.SeasonsPerYear - 1 && LastDay.Falls(world, year))
            {
                world.Chronicle.EnterSystem(_systems.Count);
                LastDay.Fall(world, year);
            }

            // Before the next step opens, so the log is settled while it is still this step's.
            world.Chronicle.CloseStep();
        }

        Observe(world, year);

        // Leave the clock on the next year to simulate, so Run and Advance can resume.
        world.Now = Stamp.Opening(year + 1);
    }

    /// <summary>
    /// Samples the measures that move, once a year, after every system has run.
    /// </summary>
    /// <remarks>
    /// <para><b>Deliberately not another system.</b> <see cref="SystemOrder"/> is folded
    /// into the run's identity because every entry in it changes the history that comes out. An
    /// observer that reads state, draws no random numbers and writes nothing back changes none of
    /// it, and declaring it there would make two runs with identical histories claim different
    /// identities — which is the opposite of what that hash is for.</para>
    ///
    /// <para><b>After the systems, so a reading is the year as it ended</b> — the same instant the
    /// export's final-year fields are taken from, which is what makes the last point of every
    /// series agree with the snapshot printed beside it. A realm's effective values are settled at
    /// the top of the year and unchanged since, so reading them here is still reading the values
    /// the year was actually governed by.</para>
    /// </remarks>
    internal static void Observe(WorldState world, int year)
    {
        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            SeriesLog series = world.Series;
            EntityId id = civilization.Id;

            series.Record(id, Measures.Population, year, civilization.Population);

            RealmFortunes fortunes = civilization.Fortunes;
            series.Record(id, Measures.Weariness, year, fortunes.Weariness);
            series.Record(id, Measures.Calamity, year, fortunes.Calamity);
            series.Record(id, Measures.Triumph, year, fortunes.Triumph);
            series.Record(id, Measures.Grievance, year, fortunes.Grievance);

            CultureValues values = civilization.EffectiveValues;
            series.Record(id, Measures.Aggression, year, values.Aggression);
            series.Record(id, Measures.Expansionism, year, values.Expansionism);
            series.Record(id, Measures.Piety, year, values.Piety);
            series.Record(id, Measures.Tradition, year, values.Tradition);
            series.Record(id, Measures.Mercantile, year, values.Mercantile);
            series.Record(id, Measures.Learning, year, values.Learning);
        }

        for (int i = 0; i < world.Settlements.Count; i++)
        {
            Settlement settlement = world.Settlements[i];
            // The year a place is abandoned is the last year it stood, and what happened to it
            // that year — a sack, a famine — belongs on the track. Skipping it would leave a
            // town that fell the year it was sacked with a weariness series that ended at rest.
            if (!settlement.IsActive && settlement.AbandonedYear != year) continue;

            SeriesLog series = world.Series;
            EntityId id = settlement.Id;

            series.Record(id, Measures.Population, year, settlement.Population);

            RealmFortunes fortunes = settlement.Fortunes;
            series.Record(id, Measures.Weariness, year, fortunes.Weariness);
            series.Record(id, Measures.Calamity, year, fortunes.Calamity);
            series.Record(id, Measures.Triumph, year, fortunes.Triumph);
            series.Record(id, Measures.Grievance, year, fortunes.Grievance);

            if (settlement.Literacy is double literacy)
            {
                series.Record(id, Measures.Literacy, year, literacy);
            }
        }

        foreach (TradeRoute route in world.ActiveTradeRoutes())
        {
            world.Series.Record(route.Id, Measures.Traffic, year, route.Traffic);
        }
    }
}

/// <summary>
/// The measures the run samples, and how each one should be read.
/// </summary>
/// <remarks>
/// A measure belongs here when it moves during a run. Anything fixed at worldgen — a culture's
/// values, a person's disposition, a faith's fervour — is already a field in the export, and a
/// flat line drawn across three centuries tells a reader less than the number does.
/// </remarks>
public static class Measures
{
    public static readonly Measure Population = new("population", "", MeasureUnit.Count);

    public static readonly Measure Traffic = new("traffic", "", MeasureUnit.Fraction);

    /// <summary>Share of a town that could read (#237).</summary>
    public static readonly Measure Literacy = new("literacy", "", MeasureUnit.Fraction);

    public static readonly Measure Weariness = new("weariness", "fortunes", MeasureUnit.Fraction);
    public static readonly Measure Calamity = new("calamity", "fortunes", MeasureUnit.Fraction);
    public static readonly Measure Triumph = new("triumph", "fortunes", MeasureUnit.Fraction);
    public static readonly Measure Grievance = new("grievance", "fortunes", MeasureUnit.Fraction);

    public static readonly Measure Aggression = new("aggression", "values", MeasureUnit.Fraction);
    public static readonly Measure Expansionism =
        new("expansionism", "values", MeasureUnit.Fraction);
    public static readonly Measure Piety = new("piety", "values", MeasureUnit.Fraction);
    public static readonly Measure Tradition = new("tradition", "values", MeasureUnit.Fraction);
    public static readonly Measure Mercantile = new("mercantile", "values", MeasureUnit.Fraction);
    public static readonly Measure Learning = new("learning", "values", MeasureUnit.Fraction);
}
