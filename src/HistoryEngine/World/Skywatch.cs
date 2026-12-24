using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>One return of a named comet, in a year, at a brightness.</summary>
/// <remarks>
/// Derived from the orbit rolled at world creation, never stored and never rolled again. Two runs of
/// the same seed produce the same apparitions in the same years whatever happens in the history,
/// because the sky does not care what the history is doing — which is the property the whole idea
/// rests on. It is also what lets a later prediction be checked against something the simulation
/// knew before anybody was born.
/// </remarks>
public sealed record Apparition(int CometIndex, int Year, ApparitionGrade Grade);

/// <summary>
/// What the sky did, and who was standing under it with a pen.
/// </summary>
/// <remarks>
/// <para><b>The schedule precedes the history.</b> M17 gave generated comets orbital elements and
/// Keplerian periods before leaving them as flavour in the export. Their periods are the
/// interesting part: seed 11 carries one on 74.8
/// years and one on 160.7, so a 300-year run sees the first four times and the second twice. That is
/// long enough for the same object to be seen by people who never met, which is the only reason an
/// interval can be noticed at all.</para>
///
/// <para><b>Observation is not universal.</b> An apparition happens whether or not anyone looks. A
/// realm records it only if somebody there keeps records — a scribe, or a priesthood — and the odds
/// read that realm's learning, the brightness, and whether it was at war that year. Two realms
/// watching the same comet produce two records under two names, which is the shape a later
/// disagreement needs.</para>
///
/// <para>This class does not decide what an apparition <em>means</em>. It records that a person, in a
/// town, in a year, saw something, and how long it had been since the last time their realm saw the
/// same thing. What anyone concludes from that interval is a separate question.</para>
/// </remarks>
public static class Skywatch
{
    /// <summary>
    /// Below this a return is not worth a line, whoever was watching.
    /// </summary>
    /// <remarks>
    /// Brightness stands in for apparent magnitude: a big nucleus close to the star is a spectacle
    /// and a small one that never comes inside the world's own orbit is not. Seed 11 rolls four
    /// comets and this excludes exactly one of them — the 4.8-year visitor whose perihelion is
    /// outside the world's orbit — which is the right answer. A comet that returned sixty-two times
    /// in three centuries is weather, and a chronicle that recorded it would be a worse chronicle.
    /// </remarks>
    private const double VisibleBrightness = 6.0;

    private const double NotableBrightness = 20.0;

    private const double GreatBrightness = 60.0;

    /// <summary>
    /// A faint comet has to be rare to be worth a line.
    /// </summary>
    /// <remarks>
    /// Brightness alone is not enough, and seed 7 is why: it rolls a faint comet on a ten-year
    /// period, which under a brightness-only rule returned thirty times in three centuries and was
    /// written down a hundred and forty-eight times. Nobody chronicles a thing they saw three times
    /// before they were grown. Halley is famous because it is bright <em>and</em> comes once a
    /// lifetime; Encke comes every three years and only astronomers know its name. A bright comet
    /// still earns its line at any period — a spectacle is a spectacle — but a faint one has to be
    /// rare enough that most people who see it are seeing it for the first time.
    /// </remarks>
    private const double MinFaintPeriodYears = 25.0;

    /// <summary>Realms with nobody who keeps records never look up, however bright it was.</summary>
    private const double BaseRecordChance = 0.30;

    // -----------------------------------------------------------------------
    // What the sky does
    // -----------------------------------------------------------------------

    /// <summary>Every return of every visible comet within the run, in year then comet order.</summary>
    public static List<Apparition> Apparitions(WorldState world) =>
        Apparitions(world.Flavour.Cosmology, world.StartYear, world.EndYear);

    /// <summary>
    /// Every return of every chronicled comet between two years, in year then comet order.
    /// </summary>
    /// <remarks>
    /// <paramref name="startYear"/> is the anchor as well as the lower bound: the phase is measured
    /// from it, because that is when the history opens. Passing a narrower window to ask "did
    /// anything return around here" therefore re-anchors the whole sky and answers a different
    /// question — <see cref="ReturnsIn"/> is what that question wants.
    /// </remarks>
    public static List<Apparition> Apparitions(WorldCosmology sky, int startYear, int endYear)
    {
        var found = new List<Apparition>();

        foreach (SystemComet comet in sky.Comets)
        {
            if (!Chronicled(sky, comet, out ApparitionGrade grade, out double period)) continue;

            // Counted as first + n*period rather than accumulated with +=, because the accumulation
            // drifts and ReturnsThisYear does not: it asks the same question closed-form, and the
            // two must never round to different years or a claim can be settled against a return
            // that is not in the schedule the reader is shown. The drift only bites once a period is
            // short enough to come round hundreds of times inside a run, which is why nothing caught
            // it while every comet was being drawn on Sol's distances.
            double first = startYear + (Phase(comet) * period);
            int last = int.MinValue;
            for (int n = 0; ; n++)
            {
                double at = first + (n * period);
                if (at > endYear + 0.5) break;

                int year = (int)Math.Round(at);
                if (year < startYear || year > endYear) continue;

                // A comet on a sub-annual period is back before the year is out. It is one line in
                // the register that year, not two.
                if (year == last) continue;

                found.Add(new Apparition(comet.Index, year, grade));
                last = year;
            }
        }

        found.Sort(static (a, b) =>
        {
            int byYear = a.Year.CompareTo(b.Year);
            return byYear != 0 ? byYear : a.CometIndex.CompareTo(b.CometIndex);
        });

        return found;
    }

    /// <summary>
    /// Whether this comet is the sort of thing a register would carry at all, and how bright.
    /// </summary>
    /// <remarks>
    /// The single place that decides it, so the list of apparitions and the yearly pass that
    /// records them cannot come to different answers about the same sky.
    /// </remarks>
    public static bool Chronicled(
        WorldCosmology sky, SystemComet comet, out ApparitionGrade grade, out double periodYears)
    {
        grade = ApparitionGrade.Faint;
        periodYears = 0.0;

        if (sky.OrbitalPeriodDays <= 0.0) return false;

        double brightness = Brightness(sky, comet);
        if (brightness < VisibleBrightness) return false;

        periodYears = PeriodYears(sky, comet);
        if (periodYears <= 0.0) return false;

        grade = Grade(brightness);
        return grade > ApparitionGrade.Faint || periodYears >= MinFaintPeriodYears;
    }

    /// <summary>
    /// Where in its orbit the comet was when the history opened.
    /// </summary>
    /// <remarks>
    /// The argument of periapsis is already rolled per comet and is uncorrelated between them, so it
    /// serves as the phase without adding a field to the cosmology or drawing another number: two
    /// comets on similar periods do not arrive together, and no comet arrives in year one because
    /// that is when the chronicle happens to start.
    /// </remarks>
    private static double Phase(SystemComet comet)
    {
        double phase = (comet.ArgumentOfPeriapsisRad / (2.0 * Math.PI)) % 1.0;
        return phase < 0.0 ? phase + 1.0 : phase;
    }

    /// <summary>How long this comet takes to come back, in this world's own years.</summary>
    public static double PeriodYears(WorldCosmology sky, SystemComet comet) =>
        sky.OrbitalPeriodDays <= 0.0 ? 0.0 : comet.OrbitalPeriodDays / sky.OrbitalPeriodDays;

    /// <summary>
    /// A stand-in for apparent magnitude, in the only terms the roll gives us.
    /// </summary>
    /// <remarks>
    /// <para>Brightness falls with the square of the distance at closest approach and rises with the
    /// size of the thing catching the light. That is not photometry, but it separates a great comet
    /// from a faint one on the numbers already rolled, which is all this needs to do.</para>
    ///
    /// <para><b>The distance is measured in home orbits, not in AU.</b> Both halves of the falloff
    /// are relative to the people looking: the starlight the comet catches goes as the star's
    /// luminosity over its distance squared, and the habitable orbit is placed at the distance where
    /// that flux is right — so a comet one home orbit out is lit like a comet at 1 AU from the Sun,
    /// whatever the star is. Dividing by raw AU instead assumes a Sun, and on an M dwarf whose world
    /// sits at a fifteenth of an AU it declares perfectly ordinary comets to be spectacles by a
    /// factor of two hundred. The thresholds below are calibrated against Sol and stay where they
    /// are; what changes is that the number handed to them now means the same thing on every star.
    /// </para>
    /// </remarks>
    public static double Brightness(WorldCosmology sky, SystemComet comet)
    {
        if (comet.PerihelionAu <= 0.0 || sky.OrbitalDistanceAu <= 0.0) return 0.0;

        double homeOrbits = comet.PerihelionAu / sky.OrbitalDistanceAu;
        return comet.NucleusRadiusKm / (homeOrbits * homeOrbits);
    }

    private static ApparitionGrade Grade(double brightness) => brightness switch
    {
        >= GreatBrightness => ApparitionGrade.Great,
        >= NotableBrightness => ApparitionGrade.Notable,
        _ => ApparitionGrade.Faint,
    };

    // -----------------------------------------------------------------------
    // Who was watching
    // -----------------------------------------------------------------------

    /// <summary>
    /// Whether this comet came back in a given year, give or take.
    /// </summary>
    /// <remarks>
    /// Anchored at the history's own start year, whatever window the caller cares about. This is the
    /// question an adjudication asks and it must be asked this way: the alternative — building a
    /// short list of apparitions around the year in question — re-anchors the phase to that window
    /// and cheerfully reports returns that never happened.
    /// </remarks>
    public static bool ReturnsIn(
        WorldCosmology sky, SystemComet comet, int year, int startYear, int slack)
    {
        for (int at = year - slack; at <= year + slack; at++)
        {
            if (at < startYear) continue;
            if (ReturnsThisYear(sky, comet, at, startYear, out _)) return true;
        }

        return false;
    }

    /// <summary>Records this year's returns, in whichever realms had anyone to record them.</summary>
    public static void Record(WorldState world, int year)
    {
        WorldCosmology sky = world.Flavour.Cosmology;
        if (sky.OrbitalPeriodDays <= 0.0) return;

        foreach (SystemComet comet in sky.Comets)
        {
            if (!ReturnsThisYear(sky, comet, year, world.StartYear, out ApparitionGrade grade))
            {
                continue;
            }

            foreach (Civilization civilization in world.ActiveCivilizations())
            {
                Watch(world, civilization, comet, grade, year);
            }
        }
    }

    /// <summary>Settles anything the sky was due to answer this year.</summary>
    /// <remarks>
    /// Run after the year's sightings so that a prediction and the return it named are settled in
    /// the order a reader would expect: the comet is written down, and then the person who said it
    /// would be there is borne out.
    /// </remarks>
    public static void Answer(WorldState world, int year) => SkyClaims.Settle(world, year);

    private static bool ReturnsThisYear(
        WorldCosmology sky,
        SystemComet comet,
        int year,
        int startYear,
        out ApparitionGrade grade)
    {

        if (!Chronicled(sky, comet, out grade, out double period)) return false;

        // Which return, if any, rounds to this year. Compared on the rounded year rather than a
        // tolerance so that the answer here and the list in Apparitions can never disagree.
        double first = startYear + (Phase(comet) * period);
        double turns = (year - first) / period;
        for (int n = (int)Math.Floor(turns) - 1; n <= (int)Math.Ceiling(turns) + 1; n++)
        {
            if (n < 0) continue;
            if ((int)Math.Round(first + (n * period)) == year) return true;
        }

        return false;
    }

    /// <summary>
    /// Whether this realm wrote it down, and who held the pen.
    /// </summary>
    /// <remarks>
    /// Forked on the comet, the year and the realm, so whether one realm saw something cannot move
    /// with the founding of another. The observer is chosen rather than drawn: the person in the
    /// realm most given to letters is the one who records it, which makes the record follow the
    /// realm's actual learning rather than a second roll.
    /// </remarks>
    private static void Watch(
        WorldState world,
        Civilization civilization,
        SystemComet comet,
        ApparitionGrade grade,
        int year)
    {
        Figure? watcher = Recorder(world, civilization, year);
        if (watcher is null) return;

        double chance = BaseRecordChance
            + (world.ValuesFor(civilization).Learning * 0.34)
            + (watcher.Disposition.Values.Learning * 0.20)
            + grade switch
            {
                ApparitionGrade.Great => 0.24,
                ApparitionGrade.Notable => 0.10,
                _ => 0.0,
            };

        // A realm fighting for its life is not keeping a register of the sky.
        if (Fighting(world, civilization)) chance -= 0.22;

        IRng fate = world.Root
            .Fork("skywatch", comet.Index)
            .Fork("year", year)
            .Fork("realm", civilization.Id.ToDiscriminator());
        if (!fate.Chance(DetMath.Clamp01(chance))) return;

        int? prior = LastSeenBy(world, civilization, comet.Index, year);
        EntityId place = world.ResidenceOf(watcher);

        watcher.Observations.Add(
            new SkyObservation(comet.Index, year, civilization.Id, place, prior, grade));

        LifeStories.Remember(
            watcher,
            MemoryKind.Wonder,
            year,
            EventKind.ApparitionRecorded,
            location: place,
            intensity: grade switch
            {
                ApparitionGrade.Great => 0.82,
                ApparitionGrade.Notable => 0.62,
                _ => 0.45,
            });

        var data = new DetMap<string, string>
        {
            ["grade"] = GradePhrase(grade),
            ["comet"] = comet.Index.ToString(System.Globalization.CultureInfo.InvariantCulture),
        };
        if (prior is int seen)
        {
            data["since"] = Chronicle.Years(year - seen);
        }

        world.Chronicle.Record(
            year,
            EventKind.ApparitionRecorded,
            watcher.Id,
            obj: civilization.Id,
            location: place,
            data: data,
            significance: grade == ApparitionGrade.Great
                ? Significance.Notable
                : Significance.Routine);

        // Offered here so that a claim rests on exactly what its claimant had in front of them.
        SkyClaims.Consider(world, watcher, watcher.Observations[^1], year);
    }

    /// <summary>
    /// The person in this realm who would have written it down.
    /// </summary>
    /// <remarks>
    /// A realm with no scribe and no priesthood keeps no register, and that is a real difference
    /// between realms rather than an oversight: whether an apparition survives into the record at all
    /// depends on somebody's trade, which is the same reason half of what we know about real comets
    /// comes from monasteries.
    /// </remarks>
    private static Figure? Recorder(WorldState world, Civilization civilization, int year)
    {
        Figure? best = null;
        double bestLearning = -1.0;

        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.CivilizationId != civilization.Id) continue;
            if (figure.AgeIn(year) < Succession.MajorityAge) continue;
            if (figure.Occupation is not (Occupation.Scribe or Occupation.Clergy)) continue;
            if (!world.Settlements.Contains(world.ResidenceOf(figure))) continue;

            double learning = figure.Disposition.Values.Learning;
            if (learning > bestLearning
                || (learning == bestLearning && best is not null && figure.Id.CompareTo(best.Id) < 0))
            {
                best = figure;
                bestLearning = learning;
            }
        }

        return best;
    }

    /// <summary>
    /// The last year this realm recorded this same body, if it ever did.
    /// </summary>
    /// <remarks>
    /// The interval is the whole point of keeping the prior year rather than deriving it later. A
    /// scribe knows how long it has been only if their own realm's register goes back that far, and a
    /// realm that lost its records has to start counting again — which is a fact about that realm's
    /// continuity, and exactly the fact a later claim will stand or fall on.
    /// </remarks>
    private static int? LastSeenBy(
        WorldState world, Civilization civilization, int cometIndex, int before)
    {
        int? last = null;
        foreach (Figure figure in world.Figures)
        {
            foreach (SkyObservation seen in figure.Observations)
            {
                // The realm on the record, not the realm the writer ended up in.
                if (seen.RealmId != civilization.Id) continue;
                if (seen.CometIndex != cometIndex || seen.Year >= before) continue;
                if (last is null || seen.Year > last) last = seen.Year;
            }
        }

        return last;
    }

    private static bool Fighting(WorldState world, Civilization civilization)
    {
        foreach (War war in world.ActiveWars())
        {
            if (war.Involves(civilization.Id)) return true;
        }

        return false;
    }

    public static string GradePhrase(ApparitionGrade grade) => grade switch
    {
        ApparitionGrade.Great => "a great comet",
        ApparitionGrade.Notable => "a comet",
        _ => "a faint comet",
    };
}
