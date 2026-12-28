using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Choosing a life for someone the chronicle has started to follow.
/// </summary>
/// <remarks>
/// <para>Raised notables arrive with the career the office implies; children choose, once, when
/// they come of age. The choice is weighted by a blend of their people's values and their own
/// — <see cref="Disposition.Decides"/> — so a follower of a pious people takes holy orders and
/// a rebel of the same people may not. A parent's trade pulls the same way, harder on a
/// follower than on a rebel, which is what makes a marshal's child likelier to serve than a
/// merchant's without making it certain.</para>
///
/// <para>An office is a posting, not a new birth. Taking one puts them in the career the seat
/// is — clergy, arms, office — and laying it down (alive) puts them back. Death leaves them
/// as they were in the post. The title itself stays on the holding; occupation is what they
/// were doing that year.</para>
///
/// <para>Forked on the figure's own id, so the year they turn sixteen cannot change what they
/// become, and adding a later child cannot reshuffle an earlier one.</para>
/// </remarks>
public static class Occupations
{
    /// <summary>How hard a parent's trade pulls, at no independence.</summary>
    private const double FamilyPull = 0.7;

    /// <summary>How much more a matching career weighs when a court is filling a seat.</summary>
    private const double OfficeMatch = 1.0;

    /// <summary>How much a mismatch still weighs — never zero, or a realm with no soldiers
    /// could never name a marshal from its own house.</summary>
    private const double OfficeMismatch = 0.28;

    public static Occupation ForOffice(OfficeKind office) => office switch
    {
        OfficeKind.Marshal => Occupation.Soldiery,
        OfficeKind.HighPriest => Occupation.Clergy,
        OfficeKind.Governor => Occupation.Official,
        OfficeKind.GuildMaster => Occupation.Guild,
        OfficeKind.Merchant => Occupation.Merchant,
        _ => Occupation.Court,
    };

    public static Occupation FromOrigin(FigureOrigin origin) => origin switch
    {
        FigureOrigin.Soldiery => Occupation.Soldiery,
        FigureOrigin.Clergy => Occupation.Clergy,
        FigureOrigin.Guild => Occupation.Guild,
        FigureOrigin.Merchant => Occupation.Merchant,
        _ => Occupation.None,
    };

    /// <summary>
    /// Puts this person in the career their open offices require, or restores the one they
    /// had before, unless they died in the post.
    /// </summary>
    public static void Sync(WorldState world, Figure figure, int year, bool died = false)
    {
        if (died) return;

        OfficeHolding? posting = CareerOffice(figure);
        if (posting is not null)
        {
            Occupation implied = ForOffice(posting.Kind);
            if (figure.Occupation == implied) return;

            RememberPrior(figure);
            Take(world, figure, implied, year);
            return;
        }

        Occupation home = figure.PriorOccupation != Occupation.None
            ? figure.PriorOccupation
            : FromOrigin(figure.Origin);

        figure.PriorOccupation = Occupation.None;

        // A priesthood that would not have married them will not take them back. Holding an
        // office overwrites the career, so a cleric who was crowned reads as Court for the length
        // of the reign — long enough to marry without the vow noticing — and this restore was
        // handing them their orders again on the way out. They keep the court instead, which is
        // where the marriage put them.
        if (home == Occupation.Clergy && BarredFromOrders(world, figure))
        {
            home = Occupation.Court;
        }

        if (home == Occupation.None)
        {
            if (figure.AgeIn(year) < Succession.MajorityAge)
            {
                figure.Occupation = Occupation.None;
            }
            else if (figure.Occupation == Occupation.Official)
            {
                // A posting is not a life. A cadet too remote for the household pass to give
                // them a trade can still be seated, and without this they would leave office
                // still wearing it. Dynasts go back to court; FromOrigin cannot help them,
                // because they arrived Unrecorded.
                //
                // Somebody raised out of a town is the exception, and the reason this is not
                // simply Court. They were invented to hold the seat and so have no trade behind
                // them, and the town door used to hand them one — standing, and nothing under it.
                // Now they roll for a life the way a child does, off their own id, so the man who
                // lays down a governorship goes back to a craft or a counting-house rather than to
                // a court he has never attended. Forked on the figure alone, so a governor who
                // takes and lays down three seats returns to the same trade every time.
                Take(
                    world,
                    figure,
                    figure.Origin == FigureOrigin.Townsfolk
                        ? Choose(
                            world,
                            figure,
                            world.Root.Fork("occupation", figure.Id.ToDiscriminator()))
                        : Occupation.Court,
                    year);
            }

            return;
        }

        if (home != figure.Occupation)
        {
            Take(world, figure, home, year);
        }
    }

    /// <summary>
    /// Gives this figure a career if they are old enough and do not already have one.
    /// </summary>
    public static void Ensure(WorldState world, Figure figure, int year)
    {
        if (figure.Occupation != Occupation.None) return;

        int age = figure.IsAlive ? figure.AgeIn(year) : figure.AgeAtDeath ?? 0;
        if (age < Succession.MajorityAge) return;

        IRng rng = world.Root.Fork("occupation", figure.Id.ToDiscriminator());
        Take(world, figure, Choose(world, figure, rng), year);
    }

    /// <summary>How the chronicle names the trade, in the case the template expects.</summary>
    public static string Phrase(Occupation occupation) => occupation switch
    {
        Occupation.Soldiery => "arms",
        Occupation.Clergy => "holy orders",
        Occupation.Guild => "a craft",
        Occupation.Merchant => "trade",
        Occupation.Court => "the court",
        Occupation.Official => "office",
        Occupation.Scribe => "letters",
        Occupation.Miner => "the mines",
        Occupation.Fisher => "fishing",
        Occupation.Farmer => "the fields",
        Occupation.Shepherd => "the herds",
        _ => "a trade",
    };

    /// <summary>How strongly this person fits a seat, for a court choosing among courtiers.</summary>
    public static double Affinity(Figure figure, OfficeKind office)
    {
        if (figure.Occupation == Occupation.None) return OfficeMismatch;
        if (figure.Occupation == ForOffice(office)) return OfficeMatch;

        return OfficeMismatch;
    }

    /// <summary>
    /// Whether a vow of celibacy stands between this figure and holy orders.
    /// </summary>
    /// <remarks>
    /// The other half of <c>HouseholdSystem.VowedToCelibacy</c>, which refuses the marriage of
    /// someone already in orders. Without this the rule fires in one direction only, and the
    /// chronicle records a man marrying and taking holy orders in the same year in a faith whose
    /// own scripture forbids it — which is exactly what it did.
    ///
    /// <para>Asked of the faith the figure professes, and of the faith of the place they live in
    /// when they profess none. The fall-back is not a nicety: a spouse invented for a wedding is
    /// raised into the record with no faith at all and is given a career in the same pass, so
    /// asking only what they professed let exactly the person this rule exists for through the
    /// door — married in one line, ordained in the next, and holding the town's celibate faith by
    /// the following spring. Whoever ordains them is the temple standing where they live, and that
    /// temple's vow is the one that binds. A married figure in a place of no faith, or of a faith
    /// that permits it, is barred from nothing.</para>
    /// </remarks>
    public static bool BarredFromOrders(WorldState world, Figure figure)
    {
        EntityId faith = figure.ReligionId;

        if (faith.IsNone)
        {
            EntityId home = world.ResidenceOf(figure);
            if (world.Settlements.Contains(home)) faith = world.Settlements[home].ReligionId;
            if (!world.MayHold(figure.CivilizationId, faith)) faith = EntityId.None;
        }

        // Residence, then the realm — the same two questions, in the same order, that
        // ReligionSystem.ConvertTheFaithless will ask when it hands this person a faith. Asking
        // only the first left the door open for exactly one person: someone ordained while
        // professing nothing, in a town professing nothing, in a realm whose own faith is
        // celibate. They broke no rule at any single moment and were a married priest of a
        // celibate faith by the time the realm's faith reached them.
        if (faith.IsNone && world.Civilizations.Contains(figure.CivilizationId))
        {
            faith = world.Civilizations[figure.CivilizationId].StateReligionId;
        }

        if (faith.IsNone || !world.Religions.Contains(faith)) return false;

        Religion held = world.Religions[faith];
        return !held.HasPriests || (figure.IsMarried && held.Character.CelibateClergy);
    }

    public static Occupation Choose(WorldState world, Figure figure, IRng rng)
    {
        double[] weights = Weights(world, figure);
        var options = new[]
        {
            Occupation.Soldiery,
            Occupation.Clergy,
            Occupation.Guild,
            Occupation.Merchant,
            Occupation.Court,
            Occupation.Scribe,
        };

        Occupation chosen = rng.PickWeighted(options, occupation => weights[IndexOf(occupation)]);
        return CommonTrade(world, figure, chosen) ?? chosen;
    }

    /// <summary>How often somebody of a town takes up what the town lives by, and how often when a parent did.</summary>
    private const double TownPull = 0.22, ParentPull = 0.55;

    /// <summary>
    /// What this person does instead, with <see cref="WorldFeatures.CommonTrades"/>: the common work of the town they live in.
    /// </summary>
    /// <remarks>
    /// Never for a house that rules, whose children do not go down the mines, nor for a people an author wrote. The usual
    /// choice is drawn first and this has a stream of its own, so nobody else's career moves. It adds nobody to the record.
    /// </remarks>
    private static Occupation? CommonTrade(WorldState world, Figure figure, Occupation chosen)
    {
        if (!world.Config.Features.HasFlag(WorldFeatures.CommonTrades)) return null;
        if (chosen is Occupation.Court or Occupation.Clergy || !figure.DynastyId.IsNone) return null;
        if (!world.Config.Features.HasFlag(WorldFeatures.FreePeoples) && world.Peoples?.IsWritten(figure.CivilizationId) == true) return null;

        EntityId home = world.ResidenceOf(figure);
        if (!world.Settlements.Contains(home)) return null;
        Occupation? local = world.Settlements[home].Specialization switch
        {
            SettlementSpecialization.Mining => Occupation.Miner,
            SettlementSpecialization.Fishing => Occupation.Fisher,
            SettlementSpecialization.Farming => Occupation.Farmer,
            SettlementSpecialization.Pastoral => Occupation.Shepherd,
            _ => null,
        };
        if (local is null) return null;

        bool inherited = Does(figure.MotherId) || Does(figure.FatherId);
        return world.Root.Fork("common-trade", figure.Id.ToDiscriminator()).Chance(inherited ? ParentPull : TownPull) ? local : null;

        bool Does(EntityId parent) => world.Figures.Contains(parent) && world.Figures[parent].Occupation == local;
    }

    /// <summary>Whether this is one of the common trades.</summary>
    internal static bool IsCommon(Occupation occupation) => occupation >= Occupation.Miner;

    /// <summary>The complete, inspectable pull on a first career before its one random draw.</summary>
    internal static double[] Weights(
        WorldState world,
        Figure figure,
        bool includeMentor = true,
        bool includeSiege = true)
    {
        Culture culture = world.CultureOf(figure);
        CultureValues decided = figure.Disposition.Decides(culture.Values);
        double independence = figure.Disposition.Independence;

        var weights = new[]
        {
            0.08 + (decided.Aggression * 1.10) + (decided.Expansionism * 0.40),
            0.08 + (decided.Piety * 1.20),

            // Tradition buys a craft. It used to buy standing in a town instead, at 0.70, and when
            // that stopped being a career the pull had nowhere to go — a people who valued tradition
            // above all else would have read as a people of letters and counting-houses. A craft is
            // the trade that is actually inherited and taught, so it takes 0.45 of the 0.70 and the
            // scribe's existing 0.25 below carries the rest.
            0.08 + (decided.Learning * 1.10) + (decided.Tradition * 0.45),
            0.08 + (decided.Mercantile * 1.20),
            0.06 + (figure.Disposition.Centralism * 0.25),
            0.05 + (decided.Learning * 1.15) + (decided.Tradition * 0.25),
        };

        if (!figure.DynastyId.IsNone)
        {
            weights[IndexOf(Occupation.Court)] += 0.12 + ((1.0 - independence) * 0.35);
        }

        PullToward(world, figure.MotherId, independence, weights);
        PullToward(world, figure.FatherId, independence, weights);
        if (includeMentor) PullTowardMentor(world, figure, weights);
        if (includeSiege) PullFromSiege(figure, weights);

        // A vow taken after a wedding is not a vow. Zeroing the weight rather than removing the
        // option keeps the array — and therefore the number of draws this roll makes — the same
        // for everyone, which is what stops a married figure's existence from shifting the
        // careers of everyone chosen after them.
        if (BarredFromOrders(world, figure)) weights[IndexOf(Occupation.Clergy)] = 0.0;

        return weights;
    }

    private static void Take(WorldState world, Figure figure, Occupation occupation, int year)
    {
        if (!EnterCareer(world, figure, occupation, year)) return;

        // Which guild, once we know they are in one. Asked here rather than in Ensure so that a
        // guild master raised into the record, and a figure who came back to the guild after an
        // office, both arrive with a trade — everyone who takes the career passes through here.
        Crafts.Ensure(world, figure, year);
    }

    /// <summary>
    /// Puts a career on a figure and writes the one record of it, without choosing a craft.
    /// </summary>
    /// <remarks>
    /// <para><b>The single writer of <see cref="EventKind.OccupationTaken"/>.</b> Split out of
    /// <see cref="Take"/> for <see cref="Levies"/>, which is the one caller that already knows
    /// which trade it is raising somebody for and so must not have one drawn for it. Everyone
    /// else goes through <see cref="Take"/> and gets the draw.</para>
    ///
    /// <para>A levied craftsman has to leave both records, not one. <see cref="EventKind.CraftTaken"/>
    /// says which craft the guild was of and is explicitly documented as sitting <em>beside</em> the
    /// occupation rather than replacing it, so a guildsman whose entry into the guild was never
    /// written down is a hole in the chronicle — and one the suite catches, because a trade with no
    /// office and no <c>OccupationTaken</c> is supposed to mean somebody who died before choosing
    /// one.</para>
    ///
    /// <para>Answers whether the career actually changed, so the caller knows whether the follow-on
    /// work — a craft, here — is owed.</para>
    /// </remarks>
    internal static bool EnterCareer(
        WorldState world, Figure figure, Occupation occupation, int year)
    {
        if (figure.Occupation == occupation) return false;

        figure.Occupation = occupation;
        if (occupation == Occupation.None || !figure.IsAlive) return false;

        var data = Chronicle.Data(("occupation", Phrase(occupation)));
        if (figure.AgeIn(year) <= YoungCareerAge) data[Narration.VoiceDataKey] = "young";

        world.Chronicle.Record(
            year,
            EventKind.OccupationTaken,
            figure.Id,
            location: world.ResidenceOf(figure),
            data: data,
            significance: Significance.Routine);

        return true;
    }

    /// <summary>
    /// The oldest age at which a career reads as one chosen for them ("was bred to letters").
    /// </summary>
    /// <remarks>
    /// A few years past <see cref="Succession.MajorityAge"/>, so the trade a youth is set to on
    /// coming of age, or soon after, keeps the idiom; the clerk recalled to letters at seventy-two
    /// does not.
    /// </remarks>
    private const int YoungCareerAge = Succession.MajorityAge + 4;

    private static void RememberPrior(Figure figure)
    {
        if (figure.PriorOccupation != Occupation.None) return;
        if (figure.Occupation is Occupation.None or Occupation.Official) return;

        figure.PriorOccupation = figure.Occupation;
    }

    private static OfficeHolding? CareerOffice(Figure figure)
    {
        // Newest first: a figure who already held one seat and was then given another is doing the
        // later one, so a marshal appointed over a sitting governor reads as arms, not office.
        for (int i = figure.Offices.Count - 1; i >= 0; i--)
        {
            OfficeHolding held = figure.Offices[i];
            if (held.ToYear is not null) continue;
            if (held.Kind == OfficeKind.Consort) continue;

            return held;
        }

        return null;
    }

    private static void PullToward(
        WorldState world, EntityId parentId, double independence, double[] weights)
    {
        if (!world.Figures.Contains(parentId)) return;

        Occupation parent = world.Figures[parentId].Occupation;
        if (parent is Occupation.None or Occupation.Official || IsCommon(parent)) return;

        weights[IndexOf(parent)] += (1.0 - independence) * FamilyPull;
    }

    private static void PullTowardMentor(WorldState world, Figure figure, double[] weights)
    {
        foreach (FigureBond bond in figure.Bonds)
        {
            if (!bond.Kinds.HasFlag(BondKind.Apprentice)) continue;
            if (!world.Figures.Contains(bond.OtherId)) continue;

            Figure mentor = world.Figures[bond.OtherId];
            double pull = 0.32 + (Math.Max(0.0, bond.Trust) * 0.48);

            switch (Upbringings.FamilyOf(mentor.Occupation))
            {
                case CareerFamily.Arms:
                    weights[IndexOf(Occupation.Soldiery)] += pull;
                    break;
                case CareerFamily.Faith:
                    weights[IndexOf(Occupation.Clergy)] += pull;
                    break;
                case CareerFamily.TradeCraft:
                    // The two halves of the family split what used to go three ways, so a trade
                    // mentor pulls as hard in total as they did before the third option went.
                    weights[IndexOf(Occupation.Guild)] += pull * 0.42;
                    weights[IndexOf(Occupation.Merchant)] += pull * 0.42;
                    if (mentor.Occupation is Occupation.Guild or Occupation.Merchant)
                    {
                        weights[IndexOf(mentor.Occupation)] += pull * 0.36;
                    }
                    break;
                case CareerFamily.LettersOffice:
                    weights[IndexOf(Occupation.Court)] += pull * 0.42;
                    weights[IndexOf(Occupation.Scribe)] += pull * 0.58;
                    break;
            }
        }
    }

    /// <summary>A childhood siege changes later risk preference without dictating a career.</summary>
    private static void PullFromSiege(Figure figure, double[] weights)
    {
        foreach (SalientMemory memory in figure.Memories)
        {
            if (memory.Kind != MemoryKind.Siege) continue;

            double intensity = LifeStories.EffectiveIntensity(memory, figure.BirthYear + Succession.MajorityAge);
            double bold = figure.Disposition.Values.Aggression;
            weights[IndexOf(Occupation.Soldiery)] += intensity * bold * 0.46;

            // The other way a child reads a siege: not the walls but the work behind them. This
            // pull used to settle them into the town with nothing to do once they were there.
            weights[IndexOf(Occupation.Guild)] += intensity * (1.0 - bold) * 0.24;
        }
    }

    private static int IndexOf(Occupation occupation) => occupation switch
    {
        Occupation.Soldiery => 0,
        Occupation.Clergy => 1,
        Occupation.Guild => 2,
        Occupation.Merchant => 3,
        Occupation.Court => 4,
        Occupation.Scribe => 5,
        _ => 4,
    };
}
