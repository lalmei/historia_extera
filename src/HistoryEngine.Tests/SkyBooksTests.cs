using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>
/// What an account of the heavens must be true of: a realm that kept a register writes it more often, and it gives readings that were held
/// there when it was written, with an ending only when the sky had answered by then (#214).
/// </summary>
public sealed class SkyBooksTests
{
    private static readonly ulong[] Panel = { 2, 7, 11, 42, 99 };

    private static readonly Lazy<WorldState[]> Worlds = new(
        () => Panel.AsParallel().AsOrdered().Select(seed => HistoryRun.Execute(TestWorlds.Standard(seed)).World).ToArray());

    private static IEnumerable<(WorldState World, Artifact Book, TomeContents Contents)> Books() =>
        Worlds.Value.SelectMany(world => world.Artifacts
            .Where(book => book.TomeContents?.Kind == TomeContentKind.Cosmology)
            .Select(book => (world, book, book.TomeContents!)));

    [Fact]
    public void ABookGivesAFewReadingsThatItCarriesAndNothingLaterThanItself()
    {
        int given = 0, answered = 0;
        foreach ((WorldState world, Artifact book, TomeContents contents) in Books())
        {
            List<TomeSection> readings = contents.Sections.Where(section => section.Claim is not null).ToList();
            Assert.InRange(readings.Count, 0, 3);
            Assert.Equal(contents.Carries.Count > 0, readings.Count > 0);
            Assert.Equal(readings.Count, readings.Select(section => section.Claim).Distinct().Count());

            foreach (TomeSection section in readings)
            {
                ClaimRef told = section.Claim!.Value;
                Assert.Contains(told, contents.Carries);
                Claim claim = world.Figures[told.ClaimantId].Claims[told.ClaimId];
                Assert.True(claim.Year <= book.CreatedYear);
                Assert.Contains(claim.Reading, section.Text);
                Assert.Contains(world.NameOf(told.ClaimantId), section.Text);

                bool known = claim.SettledYear <= book.CreatedYear;
                Assert.Equal(known, section.Text.Contains("came back") || section.Text.Contains("did not come"));
                given++;
                if (known) answered++;
            }
        }

        Assert.True(given > 5 && answered > 0 && answered < given, $"{given} readings, {answered} answered.");
    }

    [Fact]
    public void ABookWithoutAFaithIsAboutARealmThatKeptARegister()
    {
        var realms = Books().Where(item => item.Contents.SubjectId.Kind == EntityKind.Civilization).ToList();
        Assert.NotEmpty(realms);
        Assert.Contains(Books(), item => item.Contents.SubjectId.Kind == EntityKind.Religion);
        foreach ((WorldState world, Artifact book, TomeContents contents) in realms)
        {
            Assert.True(SkyBooks.Of(world, contents.SubjectId, book.CreatedYear).Sightings > 0 || contents.Carries.Count > 0);
            Assert.True(book.ReligionId.IsNone);
            Assert.DoesNotContain(contents.Sections, section => section.References.Any(id => id.Kind == EntityKind.Religion));
        }
    }

    [Fact]
    public void ARegisterMakesABookOnTheSkyLikelier()
    {
        var with = (Sky: 0, All: 0);
        var without = (Sky: 0, All: 0);
        foreach (WorldState world in Worlds.Value)
        {
            foreach (Artifact book in world.Artifacts.Where(item => item.TomeContents is not null))
            {
                EntityId realm = world.Settlements[book.OriginSettlementId].CivilizationId;
                int sky = book.TomeContents!.Kind == TomeContentKind.Cosmology ? 1 : 0;
                bool kept = world.Civilizations.Contains(realm) && SkyBooks.Of(world, realm, book.CreatedYear).Sightings > 0;
                if (kept) with = (with.Sky + sky, with.All + 1);
                else without = (without.Sky + sky, without.All + 1);
            }
        }

        double kept100 = 100.0 * with.Sky / with.All, none100 = 100.0 * without.Sky / Math.Max(1, without.All);
        Assert.True(kept100 > none100, $"{with} with a register, {without} without.");
        Assert.True(kept100 < 30, $"{kept100:0.0}% of the books are on the sky.");
    }
}
