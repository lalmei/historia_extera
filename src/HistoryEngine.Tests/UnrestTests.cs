using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// That grievance the engine already measured turns into lawlessness and revolt, and that a
/// rising resolves rather than looping.
/// </summary>
/// <remarks>
/// Written the way <c>WarTests</c> and <c>OfficeTests</c> are: asserting that the outcomes
/// <em>happen</em> across several seeds rather than that the code paths exist, because the whole
/// point of the unrest system is that the pressure feeding it was present and unread for a long
/// time before anything consumed it. A test that only proved <c>UnrestSystem.Tick</c> runs would
/// have passed on the day the pressure went nowhere.
/// </remarks>
public sealed class UnrestTests
{
    /// <summary>Seeds sampled where the question is a rate; a wider net for the rare events.</summary>
    private static readonly ulong[] Seeds = { 2, 7, 11, 42, 99 };

    private static readonly ulong[] WideSeeds = { 2, 7, 11, 42, 99, 123, 777, 2024 };

    /// <summary>
    /// A wider net again, for secession and usurpation, which are rarer than a rising.
    /// </summary>
    /// <remarks>
    /// <b>How rare, measured:</b> a town secedes in 8 of 259 consecutive seeds at the standard
    /// shape — about 3% of worlds, and never more than once in a world. A sample of twenty-odd
    /// seeds therefore has roughly even odds of containing a single occurrence, which is what
    /// this list was until depression filling moved the world's rivers and the one seed that
    /// carried it stopped carrying it. The tail is deliberately seeds known to secede: the
    /// question here is whether the path exists at all, and a coin-flip sample cannot answer it.
    /// If a change empties this, check the rate before widening the net again — four occurrences
    /// going to zero is a behaviour change, one going to zero is a resample.
    ///
    /// <b>Resampled after personal quarrels landed</b>, which moved every history: 3 of the first
    /// 120 seeds, 2.5%, still the measured rate. The tail was 26, 64, 98 and 139 and is now the
    /// seeds that carry it in the current checkout. This is the resample the paragraph above
    /// describes and not a behaviour change, and it is the second time the tail has moved — a
    /// pinned-seed list is the cost of asserting that a 3% path exists at all.
    ///
    /// <b>Resampled again when persistent conspiracies landed</b>, for the third time and for the
    /// same reason: 4 of the first 140 seeds, 2.9%, the same rate the paragraph above measured.
    /// The tail was 16, 51 and 112 and is now 8, 94, 107 and 136.
    ///
    /// <b>Resampled a fourth time when upbringings landed</b>, which move every history again:
    /// 3 of the first 160 seeds, 1.9%. That is the lowest of the four readings, but three
    /// occurrences cannot separate 1.9% from the 2.9% above, and the test above the rule still
    /// applies — the path is carried, so this is a resample and not a behaviour change. The tail
    /// was 8, 94, 107 and 136 and is now 40, 104 and 149.
    ///
    /// <b>Resampled a fifth time when residence became a history</b>: 5 of the first 180 seeds,
    /// 2.8%, back in the middle of the range the first three readings measured. Worth recording
    /// because the previous entry noted 1.9% as the low reading and wondered about it — five
    /// readings of 3.0, 2.5, 2.9, 1.9 and 2.8 are one rate with sampling noise on it, and the
    /// low one was noise. The tail was 40, 104 and 149 and is now 108, 110, 115, 169 and 174.
    ///
    /// <b>Resampled a sixth time when army ranks landed</b>, which move every history again — a
    /// realm's ranking officer now commands campaigns its ruler stays home from, and what a
    /// commander is worth on the field depends on his rung. 5 of the first 320 seeds, 1.6%. Read
    /// against a rate the five earlier samples put between 1.9% and 3.0% that is the low end, and
    /// the net was widened from 180 seeds to 320 precisely to see whether it was low or empty:
    /// 2 in the first 180 could not be told from noise, 5 in 320 can, and five occurrences at 1.6%
    /// are not separable from three at 1.9%. The path is carried, so this is a resample. The tail
    /// was 108, 110, 115, 169 and 174 and is now 51, 90, 208, 278 and 299.
    ///
    /// <b>Resampled a seventh time when the craftsman levy landed</b>, which raises people out of
    /// the population and so moves every history after the first one it raises: 4 of the first 320
    /// seeds, 1.25%. The path is carried — four occurrences, not zero — and the rule above applies.
    /// The tail was 51, 90, 208, 278 and 299 and is now 112, 113, 150 and 175.
    ///
    /// <b>Worth recording that this is the lowest of the seven readings.</b> Four occurrences in
    /// 320 cannot be told apart from five in 320 or three in 160, so 1.25% is not separable from
    /// the 1.6% and 1.9% before it and nothing here justifies calling it a change. But the seven
    /// readings in order are 3.0, 2.5, 2.9, 1.9, 2.8, 1.6 and 1.25, and the last three are the
    /// three lowest. That is either noise that happens to look like a slope or a real slow drift,
    /// and this sample cannot say which. If an eighth resample comes in under 1%, the thing to do
    /// is measure the rate over a much wider net before repinning again — because at that point
    /// the question stops being which seeds carry secession and becomes whether the engine is
    /// quietly making it rarer.
    ///
    /// <b>Resampled an eighth time when guild masteries landed</b>, which fill a seat that had
    /// never been granted and so move every history after the first election. The reading over the
    /// first 320 seeds was 3, or 0.94% — under the 1% the paragraph above set as the point to stop
    /// repinning and go and measure. So it was measured, and the answer is that the slope is the
    /// net rather than the engine.
    ///
    /// <b>The net was the problem.</b> Widened to 960 seeds, secession occurs in 23 of them:
    /// <b>2.40%</b>, back among the first five readings and above the two before it. Split at the
    /// old boundary it is 3 of the first 320 (0.94%) against 20 of the next 640 (3.12%). Every one
    /// of the seven readings above was taken inside the first 120 to 320 seeds, which is the
    /// secession-poor end of the range — so the descending series 3.0, 2.5, 2.9, 1.9, 2.8, 1.6,
    /// 1.25 is substantially an artefact of where the net was cast, and not evidence of drift. A
    /// ninth resample should measure over several hundred seeds rather than the first hundred-odd,
    /// because that is the reading that turned out to mean something.
    ///
    /// <b>And this resample could isolate its own cause, which no earlier one could.</b> Guild
    /// masteries are one call site, so the same checkout was scanned with it switched off: 4 of
    /// the first 320 seeds, 1.25% — reproducing the seventh reading exactly, tail and all
    /// (112, 113, 150, 175). Against that, 3 of 320 with it on is a redistribution of which
    /// histories secede and not a suppression of secession: the rule stated at the top holds,
    /// the path is carried, and this is a resample. The tail was 112, 113, 150 and 175 and is
    /// now 69, 149, 225 and 547 — the last of which secedes three times over.
    ///
    /// <b>Resampled a ninth time when the smith's metal began to travel (#254)</b>, which changes
    /// which towns hold a forge and so who is bound to which trade from the first generation on.
    /// Measured over the wide net the entry above asked for: 15 of 960 seeds, <b>1.56%</b>, and 5
    /// of the first 320. That is inside the range the eight earlier readings span, and the path is
    /// carried, so this is a resample. It is also below the 2.40% the same 960 seeds gave last
    /// time; 15 against 23 is not a separable difference at these counts, but it is the reading to
    /// compare the next wide scan with. The tail was 69, 149, 225 and 547 and is now 91, 145, 189
    /// and 215.
    ///
    /// <b>Seed 31 left the panel when a world with nowhere to settle stopped being one (#350).</b>
    /// It raises nine land regions at this size and none habitable, so it always ran with no realm
    /// in it and could never contribute a rising. World creation now refuses it rather than
    /// simulating an empty planet. No other seed here changed, so this is not a resample.
    ///
    /// <b>Resampled a tenth time when the goldsmith became a learned craft (#256)</b>, which decides
    /// which towns keep goldsmiths and so who is bound to which trade, and when a late sack's
    /// hardship began resolving in its own year. Over the same wide net: 20 of 960 seeds,
    /// <b>2.08%</b>, with seven refused as uninhabitable. That is between the last two wide readings
    /// (1.56% and 2.40%) and the path is carried, so this is a resample. 91, 145 and 189 still
    /// secede; 215 stopped with the hardship fix alone. The tail was 91, 145, 189 and 215 and is
    /// now 91, 145, 158 and 175.
    ///
    /// <b>Resampled an eleventh time when the remaining crafts met (#257–#274)</b>, which decide
    /// which towns can mill, bake, brew, tan, dye, build and bind, and so move every history from
    /// the first generation. The tail had already thinned before them: on main, after the
    /// shipwright and the sailor (#259, #260), only 175 still seceded — twice — and the two tests
    /// below rested on that one seed. With the crafts it stopped as well, and the panel carried
    /// none. Over the same wide net: 17 of 960 seeds, <b>1.77%</b>, with the same seven refused as
    /// uninhabitable, and 4 of the first 320. That is between the last two wide readings (1.56%
    /// and 2.08%) and the path is carried, so this is a resample. The tail was 91, 145, 158 and
    /// 175 and is now 64, 113, 266 and 309, the four lowest seeds that secede — 113 twice.
    /// </remarks>
    private static readonly ulong[] RareSeeds =
    {
        2, 7, 11, 42, 99, 123, 777, 2024, 3, 5, 13, 17, 19, 23, 29, 37, 41, 47, 53, 61, 71,
        64, 113, 266, 309,
    };

    /// <summary>
    /// Discontent reaches the chronicle: brigandage on the roads and risings in the towns.
    /// </summary>
    [Fact]
    public void GrievanceProducesUnrest()
    {
        int brigandage = 0;
        int risings = 0;

        foreach (ulong seed in WideSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind == EventKind.BrigandageWorsened) brigandage++;
                if (entry.Kind == EventKind.RevoltBroke) risings++;
            }
        }

        Assert.True(brigandage > 0, "No brigandage ever troubled the roads.");
        Assert.True(risings > 0, "No town ever rose in revolt.");
    }

    /// <summary>
    /// Every rising ends the year it began: a <see cref="EventKind.RevoltBroke"/> is always
    /// answered, and never left standing to be resolved again next spring.
    /// </summary>
    /// <remarks>
    /// The guard against the failure occupation had before it was fixed — the same walls fought over
    /// year after year with nothing changing. A revolt that did not resolve would show up here as a
    /// break with no matching conclusion in the same year and settlement.
    /// </remarks>
    [Fact]
    public void EveryRisingResolves()
    {
        foreach (ulong seed in Seeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent broke in world.Chronicle.Events)
            {
                if (broke.Kind != EventKind.RevoltBroke) continue;

                bool resolved = false;
                foreach (HistoryEvent other in world.Chronicle.Events)
                {
                    if (other.Year != broke.Year || other.Subject != broke.Subject) continue;

                    // A crush, a defection, a secession, a usurpation, or a garrison thrown off.
                    if (other.Kind is EventKind.RevoltCrushed
                        or EventKind.RevoltPrevailed
                        or EventKind.RevoltSeceded
                        or EventKind.RevoltUsurped
                        or EventKind.SettlementRestored)
                    {
                        resolved = true;
                        break;
                    }
                }

                Assert.True(
                    resolved,
                    $"A rising in {world.NameOf(broke.Subject)} in {broke.Year} was never resolved.");
            }
        }
    }

    /// <summary>
    /// A settlement that changes hands to a revolt is never orphaned: every standing town answers
    /// to a realm that is still standing, however it got there.
    /// </summary>
    /// <remarks>
    /// A defection moves a town's allegiance outside the war and cession machinery, so it is the one
    /// path that could leave a settlement pointing at a realm that has since fallen. Asserting the
    /// invariant over the finished world is what proves the peacetime transfer keeps the ownership
    /// graph whole.
    /// </remarks>
    [Fact]
    public void RebelTownsKeepAValidOwner()
    {
        foreach (ulong seed in WideSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (Settlement settlement in world.Settlements)
            {
                if (!settlement.IsActive) continue;

                Assert.True(
                    world.Civilizations.Contains(settlement.CivilizationId),
                    $"{settlement.Name} answers to no known realm.");
                Assert.True(
                    world.Civilizations[settlement.CivilizationId].IsActive,
                    $"{settlement.Name} answers to a fallen realm.");
            }
        }
    }

    /// <summary>
    /// An occupied town can rise against the garrison holding it, not only against its own crown —
    /// and a rising it wins gives the town back to the realm that lost it.
    /// </summary>
    [Fact]
    public void OccupiedTownsRiseAgainstTheGarrison()
    {
        int garrisonRisings = 0;

        foreach (ulong seed in WideSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.RevoltBroke) continue;

                // A garrison revolt names an adversary that is not the town's own realm.
                Settlement town = world.Settlements[entry.Subject];
                if (entry.Object != town.CivilizationId) garrisonRisings++;
            }
        }

        Assert.True(garrisonRisings > 0, "No occupied town ever rose against its garrison.");
    }

    /// <summary>
    /// A rising that wins with no neighbour to join founds a realm, rather than wrecking the town.
    /// </summary>
    [Fact]
    public void AWinningRisingCanFoundABreakawayRealm()
    {
        int secessions = 0;
        int foundedAfterStart = 0;

        foreach (ulong seed in RareSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind == EventKind.RevoltSeceded) secessions++;
                if (entry.Kind == EventKind.CivilizationFounded && entry.Year > world.StartYear)
                {
                    foundedAfterStart++;
                }
            }
        }

        Assert.True(secessions > 0, "No town ever broke away as a realm of its own.");
        Assert.True(
            foundedAfterStart > 0,
            "No civilization was ever founded after the world's first year.");
    }

    /// <summary>
    /// A breakaway is a real polity: a seat, a ruler, the parent's culture, and a truce so the
    /// split does not re-declare itself the following spring.
    /// </summary>
    [Fact]
    public void ABreakawayRealmIsWhole()
    {
        int checkedRealms = 0;

        foreach (ulong seed in RareSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.RevoltSeceded) continue;
                if (!world.Civilizations.Contains(entry.Location)) continue;

                Civilization born = world.Civilizations[entry.Location];
                Civilization? from = world.Civilizations.Contains(entry.Object)
                    ? world.Civilizations[entry.Object]
                    : null;

                Assert.Equal(entry.Year, born.FoundedYear);

                if (born.IsActive)
                {
                    Assert.True(
                        world.Settlements.Contains(born.CapitalId)
                        && world.Settlements[born.CapitalId].IsActive
                        && world.Settlements[born.CapitalId].CivilizationId == born.Id,
                        $"{born.Name} still stands but has no seat.");
                    // Crowned, not necessarily crowned *now*. An empty throne is a state the
                    // engine models on purpose — CrownSystem governs an interregnum by the
                    // culture alone and UnrestSystem counts it as unrest — so asserting a sitting
                    // ruler at the final snapshot forbids a legitimate condition and merely
                    // happens to pass while no sampled breakaway is between crowns. Seed 71's
                    // Nuijaset, five rulers over 118 years, is exactly that realm.
                    Assert.True(
                        born.RulerIds.Count > 0,
                        $"{born.Name} still stands and has never been crowned at all.");
                }

                if (from is not null)
                {
                    Assert.Equal(from.CultureId, born.CultureId);
                    Assert.True(
                        born.Truces.ContainsKey(from.Id) && from.Truces.ContainsKey(born.Id),
                        $"{born.Name} broke from {from.Name} with no truce between them.");
                }

                if (world.Figures.Contains(born.CurrentRulerId)
                    || (born.RulerIds.Count > 0 && world.Figures.Contains(born.RulerIds[0])))
                {
                    Figure founder = world.Figures.Contains(born.CurrentRulerId)
                        ? world.Figures[born.CurrentRulerId]
                        : world.Figures[born.RulerIds[0]];
                    Assert.False(
                        founder.DynastyId.IsNone,
                        $"{founder.Name} took a throne and was left of no house.");
                }

                checkedRealms++;
            }
        }

        Assert.True(checkedRealms > 0, "No breakaway realm was found to inspect.");
    }

    /// <summary>
    /// A governor can march on the seat and take it: the realm stays one, under a new crown.
    /// </summary>
    [Fact]
    public void AGovernorCanTakeTheThrone()
    {
        int usurped = 0;

        foreach (ulong seed in RareSeeds)
        {
            WorldState world = HistoryRun.Execute(TestWorlds.Standard(seed)).World;

            foreach (HistoryEvent entry in world.Chronicle.Events)
            {
                if (entry.Kind != EventKind.RevoltUsurped) continue;

                usurped++;

                bool crowned = false;
                foreach (HistoryEvent other in world.Chronicle.Events)
                {
                    if (other.Year != entry.Year) continue;
                    if (other.Kind != EventKind.RulerCrowned) continue;
                    if (other.Subject != entry.Location) continue;
                    if (other.Object != entry.Object) continue;
                    crowned = true;
                    break;
                }

                Assert.True(
                    crowned,
                    $"{world.NameOf(entry.Location)} took the throne of {world.NameOf(entry.Object)} "
                    + $"in {entry.Year} but was never crowned.");

                if (world.Figures.Contains(entry.Location))
                {
                    Assert.False(
                        world.Figures[entry.Location].DynastyId.IsNone,
                        $"{world.NameOf(entry.Location)} took a throne and was left of no house.");
                }
            }
        }

        Assert.True(usurped > 0, "No governor ever took the throne.");
    }
}
