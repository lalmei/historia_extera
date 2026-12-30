using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>What kind of thing an artifact is. Explicit values — part of the export format.</summary>
public enum ArtifactKind
{
    Regalia = 0,
    Weapon = 1,
    Relic = 2,
    Tome = 3,
    Idol = 4,
    Jewel = 5,
    Clothing = 6,
    Armor = 7,
}

/// <summary>What became of a thing at the moment it was lost. Explicit values — part of the export.</summary>
/// <remarks>
/// Decided when the loss happens and never afterwards, because everything later rests on it: a
/// crown that burned cannot be found, one left in an empty town can, and one carried off by robbers
/// went somewhere nobody wrote down (#229). The phrase kept beside it is for reading only.
/// </remarks>
public enum LossFate
{
    /// <summary>Burned, broken or melted. Nothing is left to look for.</summary>
    Destroyed = 0,

    /// <summary>Still lying where it was last kept, whoever lives there now.</summary>
    LeftBehind = 1,

    /// <summary>Carried off by people the record cannot name, to a place it does not hold.</summary>
    Taken = 2,
}

/// <summary>The kind of account preserved inside a <see cref="ArtifactKind.Tome"/>.</summary>
/// <remarks>
/// Explicit values because the kind crosses the export boundary. A tome's kind says what
/// questions its sections answer; the subject id says who or what those answers are about.
/// </remarks>
public enum TomeContentKind
{
    Biography = 0,
    Campaign = 1,
    ReligiousRite = 2,
    ReligiousTeaching = 3,
    Annals = 4,
    ArtifactHistory = 5,
    Cosmology = 6,
    Dedication = 7,
    RealmChronicle = 8,
    Itinerary = 9,

    /// <summary>How towns are taken and held, by an officer who was there (#240).</summary>
    SiegeManual = 10,

    /// <summary>How a craft is worked, by a master of it.</summary>
    CraftManual = 11,

    /// <summary>A merchant's roads, and what the towns on them are good for.</summary>
    RouteBook = 12,

    /// <summary>A tale about somebody long dead, taken from an older book and changed in the telling (#239).</summary>
    Legend = 13,
}

/// <summary>What a manual teaches, and what in its author's record it rests on (#240).</summary>
/// <param name="Craft">The craft, for a handbook of one. Null for sieges and roads.</param>
/// <param name="Grounds">
/// The sieges stood at, the works made or the roads traded on. A master who made nothing the record
/// kept has the town that admitted them.
/// </param>
public sealed record TomeTeaching(Craft? Craft, IReadOnlyList<EntityId> Grounds);

/// <summary>One passage in a tome, with the entities a reader can follow from it.</summary>
/// <param name="Year">
/// When this passage was written. Later continuations keep the original sections and add new
/// ones dated to the year they were entered, so a chronicle can be updated without rewriting
/// what an earlier scribe put down.
/// </param>
public sealed record TomeSection(
    string Heading,
    string Text,
    IReadOnlyList<EntityId> References,
    int Year = 0)
{
    /// <summary>What happened in the years this passage covers, told or not (#209). Only in annals and realm chronicles.</summary>
    public IReadOnlyList<TomeEntry>? Entries { get; init; }

    /// <summary>The reading of the sky this passage gives (#214). Only in an account of the heavens.</summary>
    public ClaimRef? Claim { get; init; }
}

/// <summary>A copy made in another settlement from an exemplar already available there.</summary>
/// <remarks>
/// <para>This is a distribution record, not another famous artifact. It says that a copy was
/// made, and — once the town holding it has been sacked, burned or given up — the year it
/// stopped being somewhere a reader could go.</para>
///
/// <para>The loss is written down rather than inferred from whether the settlement is still
/// standing, because the two are not the same fact: a sacked town survives its own sack, and a
/// library that burned in it does not. Inferring it also left nothing to name the cause with.</para>
/// </remarks>
/// <param name="Illuminated">
/// Whether the copy was gilded and painted rather than written plain (#273): a treasure rather
/// than a working text. Fixed when it was bound, by a binder whose town beats gold.
/// </param>
public sealed record TomeCopy(
    int Year,
    EntityId SettlementId,
    EntityId SourceSettlementId,
    bool Illuminated = false)
{
    /// <summary>When this copy stopped surviving, or null while it is still somewhere.</summary>
    public int? LostYear { get; internal set; }

    /// <summary>What ended it — "in the sack", "abandoned with the town" — or null.</summary>
    public string? LostHow { get; internal set; }

    /// <summary>What became of it, or null while it survives.</summary>
    public LossFate? LostFate { get; internal set; }

    /// <summary>The house of letters it was lost with, or none when it was lost by itself.</summary>
    public EntityId LostWithId { get; internal set; } = EntityId.None;

    /// <summary>
    /// Whether it was found again rather than made: an old copy, carried here from the town that
    /// had lost it.
    /// </summary>
    public bool Recovered { get; internal init; }

    public bool IsExtant => LostYear is null;

    /// <summary>Whether a reader could have consulted this copy in the given year.</summary>
    public bool SurvivedTo(int year) => Year <= year && (LostYear is not int lost || lost > year);
}

/// <summary>
/// The contents fixed inside a tome when it was made.
/// </summary>
/// <remarks>
/// Stored rather than rendered from final world state: a campaign still under way when a codex
/// was written must not acquire the peace settlement thirty years later. <see cref="ContextId"/>
/// carries the war for a campaign account and is otherwise empty; section references carry the
/// rest of the people, places and events named by the text.
/// </remarks>
public sealed class TomeContents
{
    public TomeContents(
        TomeContentKind kind,
        EntityId subjectId,
        EntityId contextId,
        IReadOnlyList<TomeSection> sections,
        int year = 0)
    {
        Kind = kind;
        SubjectId = subjectId;
        ContextId = contextId;

        var stamped = new List<TomeSection>(sections.Count);
        foreach (TomeSection section in sections)
        {
            stamped.Add(section.Year == 0 && year > 0 ? section with { Year = year } : section);
        }

        Sections = stamped;
    }

    public TomeContentKind Kind { get; }

    public EntityId SubjectId { get; }

    public EntityId ContextId { get; }

    public List<TomeSection> Sections { get; }

    /// <summary>What the writer of a life, a campaign, journeys, annals or a chronicle had to go on. Null for every other kind of work.</summary>
    public LifeBasis? Basis { get; init; }

    /// <summary>What an account with a <see cref="Basis"/> has wrong, and why. A later hand can add to it. Empty for other works.</summary>
    public IReadOnlyList<TomeSlip> Slips { get; internal set; } = Array.Empty<TomeSlip>();

    /// <summary>What an account of a life says, for whoever retells it. Only on a life and a legend.</summary>
    public LifeTold? Told { get; init; }

    /// <summary>The works a legend was made from, in the order they were written. Empty for other works.</summary>
    public IReadOnlyList<EntityId> Sources { get; init; } = Array.Empty<EntityId>();

    /// <summary>What a manual teaches. Null for every other kind of work.</summary>
    public TomeTeaching? Teaches { get; init; }

    /// <summary>Where its author stood in letters when it was written. Null when a scribe did not write it.</summary>
    public TomeAuthorship? Author { get; internal set; }

    /// <summary>The latest year any passage in this work was entered.</summary>
    public int LatestYear
    {
        get
        {
            int latest = 0;
            foreach (TomeSection section in Sections)
            {
                if (section.Year > latest) latest = section.Year;
            }

            return latest;
        }
    }

    internal void Continue(TomeSection section)
    {
        if (section.Year == 0)
        {
            throw new InvalidOperationException("A continuation must be dated.");
        }

        Sections.Add(section);
    }

    /// <summary>
    /// The claims this work carries, fixed when it was written.
    /// </summary>
    /// <remarks>
    /// A book is the only thing that takes a reading of the sky further than the life of whoever
    /// held it. What is written here is what the composing realm held in the year the passage was
    /// entered — so a continuation may add readings the realm has come by since, which is a later
    /// scribe writing down more, not an earlier one being rewritten. The sections already set down
    /// are untouched either way.
    /// </remarks>
    public List<ClaimRef> Carries { get; } = new();

    /// <summary>Maximum number of additional settlement copies this work may produce.</summary>
    public int CopyLimit { get; internal set; }

    /// <summary>Copies made from this work, in chronological order.</summary>
    public List<TomeCopy> Copies { get; } = new();

    internal void CopyTo(int year, EntityId settlementId, EntityId sourceSettlementId, bool illuminated = false)
    {
        if (Copies.Count >= CopyLimit)
        {
            throw new InvalidOperationException("A tome cannot exceed its circulation limit.");
        }

        foreach (TomeCopy copy in Copies)
        {
            if (copy.SettlementId == settlementId)
            {
                throw new InvalidOperationException("A settlement cannot receive the same tome twice.");
            }
        }

        Copies.Add(new TomeCopy(year, settlementId, sourceSettlementId, illuminated));
    }

    /// <summary>Brings a copy that was left behind to a town that can read it.</summary>
    /// <remarks>
    /// Neither of the refusals in <see cref="CopyTo"/> applies. No copy is being made, so the limit
    /// on making them says nothing, and the town that lost it is the likeliest to have it back.
    /// </remarks>
    internal void RecoverCopy(TomeCopy lost, int year, EntityId settlementId)
    {
        if (lost.LostFate != LossFate.LeftBehind || !Copies.Contains(lost))
        {
            throw new InvalidOperationException("Only a copy that was left behind can be found.");
        }

        Copies.Add(new TomeCopy(year, settlementId, lost.SettlementId, lost.Illuminated)
        {
            Recovered = true,
        });
    }

    /// <summary>
    /// Loses the copy a settlement was keeping, if it still had one.
    /// </summary>
    /// <remarks>
    /// The record stays in <see cref="Copies"/>. A copy that was made and later burned is a
    /// different history from one that was never made, and both the chronicle and a reader
    /// replaying an earlier year need the first one to still be there.
    /// </remarks>
    internal bool LoseCopyAt(
        EntityId settlementId, int year, string how, LossFate fate, EntityId houseId = default)
    {
        foreach (TomeCopy copy in Copies)
        {
            if (copy.SettlementId != settlementId || !copy.IsExtant) continue;

            copy.LostYear = year;
            copy.LostHow = how;
            copy.LostFate = fate;
            if (!houseId.IsNone) copy.LostWithId = houseId;
            return true;
        }

        return false;
    }
}

public static class ArtifactKinds
{
    /// <summary>
    /// Nouns an artifact's name can be built on, per kind.
    /// </summary>
    /// <remarks>
    /// Several per kind rather than one, chosen by the artifact's own id. Naming is a pure
    /// function of identity here as it is everywhere else — nothing consults what has been named
    /// already — so the only defence against two relics out of the same shrine being called the
    /// same thing is to have more than one word for a relic. It is also simply better writing:
    /// a world with a Shroud, a Reliquary and a Censer in it reads richer than one with three
    /// Relics.
    /// </remarks>
    private static readonly string[][] Nouns =
    {
        new[] { "Crown", "Diadem", "Sceptre", "Throne" },       // Regalia
        new[] { "Sword", "Spear", "Axe", "Blade" },             // Weapon
        new[] { "Relic", "Shroud", "Reliquary", "Censer" },     // Relic
        new[] { "Book", "Codex", "Chronicle", "Testament" },    // Tome
        new[] { "Idol", "Effigy", "Statue", "Icon" },           // Idol
        new[] { "Jewel", "Circlet", "Torc", "Ring" },           // Jewel
        new[] { "Mantle", "Robe", "Cloak", "Vestment" },        // Clothing
        new[] { "Armor", "Plate", "Hauberk", "Cuirass" },       // Armor
    };

    /// <summary>The noun this artifact's name is built on: "the <b>Shroud</b> of Aigionanvos".</summary>
    public static string Noun(ArtifactKind kind, int discriminator)
    {
        int index = (int)kind;
        if (index < 0 || index >= Nouns.Length) return "Treasure";

        string[] choices = Nouns[index];

        // Non-negative regardless of the discriminator's sign, so the mapping never throws on an
        // id that arrives negative.
        return choices[Math.Abs(discriminator) % choices.Length];
    }

    public static string Label(ArtifactKind kind) => kind switch
    {
        ArtifactKind.Regalia => "regalia",
        ArtifactKind.Weapon => "a weapon",
        ArtifactKind.Relic => "a relic",
        ArtifactKind.Tome => "a book",
        ArtifactKind.Idol => "an idol",
        ArtifactKind.Jewel => "a jewel",
        ArtifactKind.Clothing => "a garment",
        ArtifactKind.Armor => "armor",
        _ => "a treasure",
    };
}

/// <summary>Where an artifact was, who claimed it, from a given year, and how it got there.</summary>
/// <param name="Fate">What became of it, on the entry that records a loss and on no other.</param>
public sealed record ArtifactHolding(
    int Year, EntityId SettlementId, EntityId OwnerId, string How, LossFate? Fate = null)
{
    /// <summary>The house of letters it was lost with, on such a loss and on no other entry.</summary>
    public EntityId LostWithId { get; init; } = EntityId.None;
}

/// <summary>
/// A made thing that outlives whoever made it.
/// </summary>
/// <remarks>
/// <para><b>A thing sits in a place and belongs to a person.</b> The settlement is where it can
/// be sacked, abandoned or copied; the owner is who can inherit it, gift it, or commission its
/// like. Treating those as one id made succession arbitrary and left famous objects as inventory
/// lines on towns. They travel together when a court moves and come apart when a treasury keeps
/// what a dead owner no longer claims.</para>
///
/// <para><b>Provenance is the point.</b> Every change of place or owner is appended, never
/// overwritten, so an object made for one ruler, inherited by a second and looted into a third
/// realm carries all three facts — which is a great deal of history in one page.</para>
/// </remarks>
public sealed class Artifact
{
    public Artifact(
        EntityId id,
        string name,
        ArtifactKind kind,
        EntityId originSettlementId,
        int createdYear,
        EntityId ownerId = default)
    {
        Id = id;
        Name = name;
        Kind = kind;
        OriginSettlementId = originSettlementId;
        CreatedYear = createdYear;
        HolderId = originSettlementId;
        OwnerId = ownerId;
        Provenance = new List<ArtifactHolding>
        {
            new(createdYear, originSettlementId, ownerId, "where it was made"),
        };
    }

    public EntityId Id { get; }

    public string Name { get; }

    public ArtifactKind Kind { get; }

    /// <summary>
    /// The craftsman who made it, if the record plausibly holds one.
    /// </summary>
    /// <remarks>
    /// <para><b>The maker, never the patron.</b> These were one field once, and the field held the
    /// patron: a crown recorded the king who paid for it and every jewel, sword and idol in every
    /// world was made by nobody at all. <see cref="PatronId"/> now carries the person who
    /// commissioned the work, which is what that id always actually was.</para>
    ///
    /// <para>Empty is a real answer. Most things were made by people nobody wrote down, and a
    /// village that holds no goldsmith produced an anonymous jewel rather than a jewel by an
    /// invented one. A book is the exception this does not touch: a tome's creator is its author,
    /// and authorship is <see cref="World.Tomes"/>' own model.</para>
    /// </remarks>
    public EntityId CreatorId { get; set; } = EntityId.None;

    /// <summary>
    /// Whoever commissioned it, if the chronicle knows. Distinct from <see cref="CreatorId"/>.
    /// </summary>
    /// <remarks>
    /// Not the same question as <see cref="OwnerId"/>, which is who claims it now. A crown
    /// commissioned by a king and inherited twice has one patron and three owners, and the first
    /// of those facts is the one that stops being recoverable the moment the object changes hands.
    /// </remarks>
    public EntityId PatronId { get; set; } = EntityId.None;

    public EntityId OriginSettlementId { get; }

    /// <summary>The faith it is sacred to, for relics and idols.</summary>
    public EntityId ReligionId { get; set; } = EntityId.None;

    /// <summary>The written account, for books, codices, chronicles and testaments.</summary>
    public TomeContents? TomeContents { get; set; }

    /// <summary>
    /// Whether a garment's cloth went through a dyers' vat, fixed when it was made (#262).
    /// </summary>
    /// <remarks>
    /// <para><b>On the object, because it is a fact about the cloth.</b> The garment is still the
    /// weaver's — the dyer worked another man's cloth by the piece and signed nothing, so
    /// <see cref="CreatorId"/> stays the loom's master — and the town it came from may lose its
    /// dyers the next year. What the garment was does not change with either, so it is written on
    /// the garment, once.</para>
    ///
    /// <para>Never true of anything but <see cref="ArtifactKind.Clothing"/>.</para>
    /// </remarks>
    public bool Dyed { get; init; }

    public int CreatedYear { get; }

    /// <summary>The settlement keeping it now. <see cref="EntityId.None"/> once it is lost.</summary>
    public EntityId HolderId { get; set; }

    /// <summary>
    /// The living person who claims it, or none while it sits in a treasury.
    /// </summary>
    public EntityId OwnerId { get; set; }

    public int? LostYear { get; set; }

    public bool IsExtant => LostYear is null;

    /// <summary>What became of it when it was lost, or null while somebody still has it.</summary>
    public LossFate? Fate => LostYear is null ? null : Provenance[^1].Fate;

    /// <summary>Everywhere it has been, and who claimed it, oldest first.</summary>
    public List<ArtifactHolding> Provenance { get; }

    /// <summary>
    /// Records a change of place, owner, or both. A no-op is refused so provenance never
    /// contains a journey the object did not make.
    /// </summary>
    public void Transfer(EntityId settlementId, EntityId ownerId, int year, string how)
    {
        if (HolderId == settlementId && OwnerId == ownerId)
        {
            throw new InvalidOperationException("An artifact cannot arrive where its owner already keeps it.");
        }

        HolderId = settlementId;
        OwnerId = ownerId;
        Provenance.Add(new ArtifactHolding(year, settlementId, ownerId, how));
    }

    public void MoveTo(EntityId settlementId, int year, string how) =>
        Transfer(settlementId, OwnerId, year, how);

    public void Lose(int year, string how, LossFate fate, EntityId houseId = default)
    {
        HolderId = EntityId.None;
        OwnerId = EntityId.None;
        LostYear = year;
        Provenance.Add(new ArtifactHolding(year, EntityId.None, EntityId.None, how, fate)
        {
            LostWithId = houseId.IsNone ? EntityId.None : houseId,
        });
    }

    /// <summary>Brings a thing that was left behind back into somebody's keeping.</summary>
    /// <remarks>
    /// The same object, with its name, its maker and everybody who ever owned it. The entry that
    /// recorded the loss stays, so the provenance shows the years nobody had it.
    /// </remarks>
    public void Recover(EntityId settlementId, EntityId ownerId, int year, string how)
    {
        if (Fate != LossFate.LeftBehind)
        {
            throw new InvalidOperationException("Only a thing that was left behind can be found.");
        }

        LostYear = null;
        HolderId = settlementId;
        OwnerId = ownerId;
        Provenance.Add(new ArtifactHolding(year, settlementId, ownerId, how));
    }

    public override string ToString() => $"{Id} {Name}";
}
