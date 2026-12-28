using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.Serialization;
using HistoryEngine.World;
using Xunit;

namespace HistoryEngine.Tests;

/// <summary>What the groups outside the realms make of themselves (#427). That nobody else notices is tested beside this.</summary>
public sealed partial class EarlyCenturiesTests
{
    private WorldState Own(WorldFeatures more = WorldFeatures.None, ulong seed = 42) =>
        Run(Pack(), true, seed, WorldFeatures.FirstPeoples | more).World;

    private static bool Within(int from, int? to, int year) => from <= year && (to is null || to > year);

    [Fact]
    public void WithoutTheOptionNothingOfItIsKept()
    {
        EarlyCenturies early = Run(Pack(), true).World.Peoples!.Early!;
        Assert.False(early.HaveTheirOwnHistory);
        Assert.Empty(early.Tribes);
        Assert.All(early.Groups, one =>
        {
            Assert.Null(one.Cause);
            Assert.Null(one.Into);
            Assert.Empty(one.Lessons);
            Assert.Equal(one.LifeAtFirst, one.Life);
            Assert.NotEqual(EarlyEnd.Left, one.End);
        });
    }

    [Fact]
    public void GroupsLearnFromThoseWhoKnow()
    {
        WorldState world = Own();
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.Contains(early.Groups, one => one.Lessons.Count > 0);
        foreach (EarlyCenturies.Group one in early.Groups)
        {
            WayOfLife life = one.LifeAtFirst;
            foreach (EarlyLesson lesson in one.Lessons)
            {
                Assert.True(Within(one.FromYear, one.ToYear is { } end ? end + 1 : null, lesson.Year));
                Assert.Equal(lesson.Lost ? 0 : 1, (lesson.Group is null ? 0 : 1) + (lesson.Town is null ? 0 : 1));
                if (lesson.Group is { } teacher)
                {
                    EarlyCenturies.Group other = early.Groups[teacher];
                    Assert.NotEqual(one.Id, teacher);
                    Assert.True(Within(other.FromYear, other.ToYear is { } last ? last + 1 : null, lesson.Year));
                }

                if (lesson.Town is { } town) Assert.True(world.Settlements[town].FoundedYear <= lesson.Year);
                if (lesson.Skill != EarlySkill.Remedies)
                {
                    life = lesson.Lost ? WayOfLife.Gathering : lesson.Skill == EarlySkill.Crops ? WayOfLife.Farming : WayOfLife.Herding;
                }
            }

            Assert.Equal(one.Life, life);
        }
    }

    [Fact]
    public void EveryEndHasACause()
    {
        EarlyCenturies early = Own().Peoples!.Early!;
        Assert.All(early.Groups, one =>
        {
            Assert.Equal(one.End is EarlyEnd.Merged or EarlyEnd.Died or EarlyEnd.Left, one.Cause is not null);
            Assert.Equal(one.End == EarlyEnd.Merged, one.Into is not null);
            if (one.Into is { } host) Assert.True(early.Groups[host].FromYear <= one.ToYear);
        });
    }

    [Theory]
    [InlineData(42)]
    [InlineData(7)]
    public void ATribeIsSeveralGroupsUnderOneChief(ulong seed)
    {
        WorldState world = Own(seed: seed);
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.NotEmpty(early.Tribes);
        Assert.Equal(early.Tribes.Count, early.Tribes.Select(one => one.Name).Distinct().Count());
        for (int i = 0; i < early.Tribes.Count; i++)
        {
            EarlyCenturies.Tribe one = early.Tribes[i];
            Assert.Equal(i, one.Id);
            Assert.Equal(one.ToYear is null, one.End is null);
            Assert.True(world.Civilizations[one.Realm].FoundedYear <= one.FromYear);
            Assert.True(one.Members.Count(member => member.FromYear == one.FromYear) >= 3);

            // One chief after another, from the first year to the last.
            Assert.Equal(one.FromYear, one.Chiefs[0].FromYear);
            Assert.Equal(one.ToYear, one.Chiefs[^1].ToYear);
            for (int c = 1; c < one.Chiefs.Count; c++) Assert.Equal(one.Chiefs[c - 1].ToYear, one.Chiefs[c].FromYear);

            foreach (EarlyMember member in one.Members)
            {
                EarlyCenturies.Group group = early.Groups[member.Group];
                Assert.True(member.FromYear >= group.FromYear && member.FromYear >= one.FromYear);
                if (one.ToYear is not null || group.ToYear is not null) Assert.NotNull(member.ToYear);

                // "The last of the tribe" is told only when no group of it lives on.
                if (one.End is TribeEnd.Joined or TribeEnd.Left or TribeEnd.Died && member.ToYear == one.ToYear)
                {
                    Assert.True(group.ToYear <= one.ToYear, $"Group {group.Id} outlived {one.Name}, which ended as {one.End}.");
                }
            }
        }

        // Nobody is in two at once.
        foreach (IGrouping<int, EarlyMember> stays in early.Tribes.SelectMany(one => one.Members).GroupBy(one => one.Group))
        {
            List<EarlyMember> all = stays.OrderBy(one => one.FromYear).ToList();
            for (int i = 1; i < all.Count; i++) Assert.True(all[i - 1].ToYear <= all[i].FromYear);
        }

        HistoryEvent formed = world.Chronicle.Events.First(one => one.Kind == EventKind.EarlyTribeFormed);
        Assert.True(world.Civilizations.Contains(formed.Object));
        Assert.DoesNotContain("{", world.Narrate(formed));
    }

    [Fact]
    public void NoTribeIsMadeOfAWrittenPeopleUnlessItsAuthorAllowsIt()
    {
        static HashSet<int> Written(WorldState world) => world.Peoples!.Ancestry!.Descents
            .Where(one => one.People is not null).Select(one => one.From.Culture).ToHashSet();

        WorldState held = Own();
        HashSet<int> written = Written(held);
        EarlyCenturies early = held.Peoples!.Early!;
        Assert.All(early.Tribes.SelectMany(one => one.Members), one => Assert.DoesNotContain(early.Groups[one.Group].Culture, written));

        EarlyCenturies free = Own(WorldFeatures.FreePeoples).Peoples!.Early!;
        Assert.Contains(free.Tribes.SelectMany(one => one.Members), one => written.Contains(free.Groups[one.Group].Culture));
    }

    [Fact]
    public void AWrittenEndingEndsTheTribesToo()
    {
        string file = Path.Combine(_folder, PeoplePack.FileName);
        Pack();
        File.WriteAllText(file, File.ReadAllText(file).Replace(
            "{\"format\":1,", "{\"format\":1,\"ending\":{\"name\":\"The Long Dark\",\"text\":\"Every fire went out.\"},", StringComparison.Ordinal));
        WorldState world = Run(PeoplePack.Load(_folder), true, 42, WorldFeatures.FirstPeoples).World;
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.All(early.Tribes, one => Assert.NotNull(one.ToYear));
        Assert.Contains(early.Groups, one => one.Cause == EarlyCause.Ending);
        Assert.DoesNotContain(world.Chronicle.Events, one => one.Kind == EventKind.EarlyTribeEnded && one.Year == world.EndYear);
    }

    [Fact]
    public void TheSameSeedMakesTheSameTribes() => Assert.Equal(
        WorldExporter.Fingerprint(Run(Pack(), true, 42, WorldFeatures.FirstPeoples).ToExport()),
        WorldExporter.Fingerprint(Run(Pack(), true, 42, WorldFeatures.FirstPeoples).ToExport()));
}

/// <summary>Those outside the realms and the towns (#427, step 3).</summary>
public sealed partial class EarlyCenturiesTests
{
    private const WorldFeatures Dealing = WorldFeatures.FirstPeoples | WorldFeatures.Contact;

    [Fact]
    public void ContactIsWithTownsInReachAndNotWithWrittenPeoples()
    {
        WorldState world = Run(Pack(), true, 42, Dealing).World;
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.NotEmpty(early.Ties);
        Assert.All(early.Ties, one =>
        {
            Settlement town = world.Settlements[one.Town];
            Assert.False(world.Peoples!.IsWritten(town.FoundedBy));
            Assert.True(town.FoundedYear <= one.FromYear);
            EarlyCenturies.Group group = early.Groups[one.Group];
            Assert.NotEqual(EarlyTemper.Apart, group.Temper);
            Assert.True(group.FromYear <= one.FromYear);
            if (group.ToYear is not null || !town.IsActive) Assert.NotNull(one.ToYear);
        });

        // One town at a time.
        foreach (IGrouping<int, EarlyCenturies.Tie> ties in early.Ties.GroupBy(one => one.Group))
        {
            List<EarlyCenturies.Tie> all = ties.OrderBy(one => one.FromYear).ToList();
            for (int i = 1; i < all.Count; i++) Assert.True(all[i - 1].ToYear <= all[i].FromYear);
        }

        Assert.All(early.Groups, one => Assert.Equal(one.End == EarlyEnd.Settled, one.Home is not null));

        // Whoever knows remedies can say which town they came from, even after their group split.
        Assert.All(early.Groups.Where(one => one.KnowsRemedies), one => Assert.NotNull(early.RemediesFrom(one)));
        Assert.Contains(world.Chronicle.Events, one => one.Kind == EventKind.EarlyTradeBegan);

        EarlyCenturies free = Run(Pack(), true, 42, Dealing | WorldFeatures.FreePeoples).World.Peoples!.Early!;
        Assert.True(free.Ties.Count > early.Ties.Count);
    }

    [Fact]
    public void WithoutContactNobodyDealsWithATown()
    {
        EarlyCenturies early = Own().Peoples!.Early!;
        Assert.Empty(early.Ties);
        Assert.DoesNotContain(early.Groups, one => one.End == EarlyEnd.Settled);
    }

    [Fact]
    public void ContactBringsTheFirstPeoples() => Assert.Equal(Dealing, FeatureNames.Parse("contact"));

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public void RefugeesFindThoseWhoLiveThere(ulong seed)
    {
        WorldState world = Run(Pack(), true, seed, WorldFeatures.FirstPeoples | WorldFeatures.Refugees).World;
        List<WildGroup> gone = world.Features.Refugees?.Groups ?? new List<WildGroup>();
        List<EarlyGuests> guests = world.Peoples!.Early!.Groups.SelectMany(one => one.Guests).ToList();
        foreach (IGrouping<EntityId, EarlyGuests> one in guests.GroupBy(guest => guest.Town))
        {
            WildGroup from = gone.Single(group => group.TownId == one.Key);
            Assert.True(one.Sum(guest => guest.People) <= from.People);
            Assert.All(one, guest => Assert.True(guest.Year > from.Year));
        }
    }
}

/// <summary>Tribes that raid, and what the realms do about it (#427, step 4).</summary>
public sealed partial class EarlyCenturiesTests
{
    private const WorldFeatures Raiding = WorldFeatures.FirstPeoples | WorldFeatures.Raids;

    [Theory]
    [InlineData(7)]
    [InlineData(42)]
    public void TribesRaidOnlyWhereTheyMay(ulong seed)
    {
        WorldState world = Run(Pack(), true, seed, Raiding).World;
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.NotEmpty(early.Raided);
        Assert.All(early.Raided, one =>
        {
            Settlement town = world.Settlements[one.Town];
            EarlyCenturies.Tribe tribe = early.Tribes[one.Tribe];
            Assert.False(world.Peoples!.IsWritten(town.FoundedBy));
            Assert.False(world.Peoples!.IsWritten(one.Realm));
            Assert.True(Within(tribe.FromYear, tribe.ToYear + 1, one.Year));
            Assert.True(town.FoundedYear <= one.Year);
            if (one.Took is null) Assert.False(one.GivenUp);
            if (one.GivenUp) Assert.Equal(one.Year, town.AbandonedYear);

            // Nobody raids a realm that pays or has made peace.
            Assert.DoesNotContain(early.Answers, held => held.Tribe == one.Tribe && held.Realm == one.Realm
                && held.Until is { } until && held.Year < one.Year && one.Year < until);
        });

        int told = world.Chronicle.Events.Count(one => one.Kind is EventKind.TownRaided or EventKind.RaidBeatenOff);
        Assert.Equal(early.Raided.Count, told);
    }

    [Fact]
    public void AnAnswerFollowsARaid()
    {
        WorldState world = Run(Pack(), true, 42, Raiding).World;
        EarlyCenturies early = world.Peoples!.Early!;
        Assert.NotEmpty(early.Answers);
        Assert.All(early.Answers, one =>
        {
            Assert.Contains(early.Raided, raid => raid.Year == one.Year && raid.Tribe == one.Tribe && raid.Town == one.Town);
            Assert.Equal(one.Reply is EarlyReply.Tribute or EarlyReply.Peace, one.Until is not null);
            if (one.Reply != EarlyReply.Hunt) Assert.Equal(0, one.TribeLost);
            if (one.Reply == EarlyReply.Walls)
            {
                Assert.DoesNotContain(early.Raided, raid => raid.Year == one.Year && raid.Town == one.Town && raid.Walled);
            }
        });
    }

    [Fact]
    public void WithoutRaidsNobodyIsRaided()
    {
        WorldState world = Run(Pack(), true, 42, Dealing).World;
        Assert.Empty(world.Peoples!.Early!.Raided);
        Assert.Empty(world.Peoples!.Early!.Answers);
        Assert.DoesNotContain(world.Chronicle.Events, one => one.Kind is >= EventKind.TownRaided and <= EventKind.TribePeace);
    }

    [Fact]
    public void TheSameSeedMakesTheSameRaids()
    {
        EarlyCenturies one = Run(Pack(), true, 42, Raiding).World.Peoples!.Early!, two = Run(Pack(), true, 42, Raiding).World.Peoples!.Early!;
        Assert.Equal(one.Raided, two.Raided);
        Assert.Equal(one.Answers, two.Answers);
    }

    [Fact]
    public void RaidsBringTheFirstPeoples() => Assert.Equal(Raiding, FeatureNames.Parse("raids"));
}
