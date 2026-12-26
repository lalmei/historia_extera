using HistoryEngine.Core;

namespace HistoryEngine.World;

/// <summary>The passages a paper may be made of, by name. The sentences are in the viewer's language files.</summary>
/// <remarks>
/// One line of text for each case, its slots separated by <c>/</c> and in reading order. A slot holds the name of its
/// place, then its passages. <c>@open.report</c> is a slot shared with other cases. <c>~</c> before a slot leaves it out half of the
/// time. <c>Name?Tag</c> asks for a tag, <c>Name?One+Two</c> for both, and <c>Name?!Tag</c> for its absence. A slot
/// with no passage that fits is left out, so a treaty has a clause on land only where land was ceded.
/// </remarks>
internal static class PaperLines
{
    internal sealed record Line(string Key, string[] Needs);

    internal sealed record Slot(bool Maybe, Line[] Lines);

    /// <summary>Slots that several cases use.</summary>
    internal static readonly (string Name, string Lines)[] Shared =
    {
        ("open.report", "Rider?!Town Short?!Town Hand?Wounded Pray?Devout Saw Angry?!Town Council?Town"),
        ("open.close", "Ink Owe Slow Pray?Devout Clerk?Learned Sheet?Mercantile Grief?Grieving Eyes?Old Snow Quiet"),
        ("open.equal", "Speaks Cold Aloud Holy?Devout Plain"),
        ("open.petition", "Kneel Council Cross Seldom Whole"),
        ("open.notice", "Gate?!Ruler Board?Council Cry?!Ruler Order?Ruler Name?Ruler Walls"),
        ("open.trial", "Clerk Present Shouting Bench"),
        ("open.will", "Sound Pray?Devout Books?Mercantile Home?Soldier Plain Ruled?Ruler"),
        ("open.travel", "Book Reckon Feet"),
        ("open.account", "Kept Partners Clean"),
        ("aside.close", "Dead?Grieving Dead2?Grieving Rival?Rival Old?Old Young?Young Pray?Devout Coin?Mercantile Book?Learned Temper?Harsh Custom?Traditional Child?Child Wound?Wounded"),
        ("aside.report", "Old?Old Harsh?Harsh Mild?Mild Pray?Devout Wound?Wounded Rival?Rival Coin?Mercantile"),
        ("close.report", "Orders Sleep Men?Needy Pray?Devout Dry"),
        ("close.close", "Write Keep Burn Door Watch?Devout Hand?Dictated Well"),
        ("close.equal", "Wait Read Seal Holy?Devout"),
        ("close.petition", "Remain Table Patience Bearer"),
        ("close.notice", "Stands Told Council?Council Seal?Ruler"),
        ("close.trial", "Read Rose Leaves"),
        ("close.will", "Witness Earlier Pray?Devout Keys"),
        ("close.travel", "End Shoes Again"),
        ("close.account", "Twice Rest Wind"),
        ("close.treaty", "Sheets Hands Bread"),
    };

    internal static readonly (string Case, string Slots)[] Cases =
    {
        // Between realms
        ("Treaty.Peace", "open Met Weary Rulers / quiet Blow Robber / cede Land?Ceded Marker?Ceded / more Also?Ceded2 / back Town?Back"
            + " / homage Knee?Homage / even Line?Even Keep?Even / truce Years?Truce Count?Truce / oath Curse?Devout Shame Heirs / @close.treaty"),
        ("Treaty.Alliance", "open Friends Need / aid Bell Third / trade Roads Gates / quarrel Third Judges / oath Curse?Devout Shame Heirs / @close.treaty"),
        ("Letter.Defiance", "@open.equal / cause Border?Border Faith?Faith Relic?Relic Revanche?Revanche Throne?Throne Take?Take Free?Homage"
            + " / pride Patience?Mild Fathers?Traditional Iron?Harsh Asked Plain / threat Spring Pasture Door / @close.equal"),
        ("Letter.Defied", "open Got Read Hall / cause Map?Border Gods?Faith Box?Relic Old?Revanche Blood?Throne Honest?Take Oath?Homage"
            + " / stand Walls Grain Few?Few Pray?Devout / @close.equal"),
        ("Letter.Break", "@open.equal / fact Ends Oath / why Silent Weight Coin?Mercantile Pray?Devout / after Roads Guests / @close.equal"),
        ("Letter.After", "@open.close / fact Signed Pen Table / land Names?Ceded River?Ceded Same?Even Knee?Homage / blame Captains Self?Mild Wait?Harsh Purse / ask Teach Hide Learn / @close.close"),

        // Reports
        ("Report.Won", "@open.report / fact Field?Open Few?Few Gate?Took Pots?Relieved Morning?Open / loss Count Priest Names / foe Error?Foe Shoes Prisoners"
            + " / ask Pay Widows Leave Carts / ~@aside.report / @close.report"),
        ("Report.Lost", "@open.report / fact Broke?Open Order?Open Bread?Took Lifted?Relieved Many?Fewer / loss Count Roll Names / blame Rain Guides Foe?Foe Late Mine?Mild"
            + " / ask Hold Men Judge Boats / ~@aside.report / @close.report"),
        ("Report.Siege", "@open.report / fact Around Ladders Fires / store Horses Water Grain / mood Sing Priest?Devout Children / ask Relief Smoke / @close.report"),
        ("Report.Revolt", "@open.report / fact Bell Tax Granary / down Dawn Street Speech / blame Strangers?Outside Few?Outside Captain?Leader Seat?Leader Yoke?Occupied / ask Mercy?Mild Rope?Harsh Bread Garrison / @close.report"),
        ("Report.Plague", "@open.report / fact First Doors Carts / loss Count Priest / done Gates Fires Market / ask Leave Physician Salt / ~@aside.report / @close.report"),

        // From a town, and what it is told
        ("Petition.Famine", "@open.petition / fact Seed Bark Mill / loss Count Cradles / ask Grain Tax Herds / promise Return Sons / @close.petition"),
        ("Petition.Mine", "@open.petition / fact Sound Rock Last / loss Lamps Young / ask Tax Fields Search / promise Know Stay / @close.petition"),
        ("Petition.Sacked", "@open.petition / fact Gate Night Three / loss Count Bell / ask Wall Men Names / promise Stones Shame / @close.petition"),
        ("Petition.Road", "@open.petition / fact Grass?!War Inn?!War Closed?War Carts?War / loss Salt Fair / ask Guard?War Bridge?!War Toll / promise Wheels Count / @close.petition"),
        ("Petition.Fire", "@open.petition / fact Oven Candle Hay / loss Part Dead / ask Timber Years / promise Tile Buckets / @close.petition"),
        ("Letter.Answer", "open Read Late Secretary / feel Harsh?Harsh Mild?Mild Pray?Devout Coin?Mercantile Plain Fathers?Traditional"
            + " / famine Carts?Famine Year?Famine / mine Tax?Mine Dig?Mine / sacked Wall?Sacked Asked?Sacked / road Guard?Road Bridge?Road / fire Timber?Fire Tile?Fire / end Shortly Thank Bearer"),

        // Between people
        ("Letter.Grief", "@open.close / fact Young?Cradle Small?Cradle Grown?Grown Blood?Violent Fever?Sick Empty?Grown Spouse?Spouse Sea?Sea / house Shoes?Cradle Bed Dog Neighbours / faith Pray?Devout Angry?Worldly Quiet / ask Come Dates Nothing / @close.close"),
        ("Letter.Comfort", "open Read Three Rode / word Useless Cradle?Cradle Name Spouse?Spouse Years?Old / pray Pray?Devout Bread Work / @close.close"),
        ("Letter.Love", "open Folded Knows Walked / fact Years Window Neighbours / self Soldier?Soldier Coin?Mercantile Book?Learned Hands?Craft Pray?Devout Plain / ask Yes Father Door / @close.close"),
        ("Letter.Posting", "@open.close / town Farming?Farming Mining?Mining Fishing?Fishing Trade?Trade Crafts?Crafts Shrine?Shrine Hamlet?Small Plain?None Wall?Military / people Council Hate Honest / wish Send Wine Visit / ~@aside.close / @close.close"),
        ("Letter.Protest", "@open.report / fact Told Seal Road / plea War?War Emptied?Emptied Counted?Emptied Raised?Raised Served / tone Proud?Harsh Meek?Mild Pray?Devout Plain / ask Hear Name Land / @close.report"),
        ("Letter.Passed", "@open.close / fact Heard Bow Name / rival Horse Uncle Teeth / plan Smile Wait Speak?Harsh Fields?Mild / ~@aside.close / @close.close"),
        ("Letter.Plot", "open Mill Fish Unsigned / why Throne?Lost Office?Office Kin?Kin Quarrel?Quarrel / plan Kill?Kill Depose?Depose Guard / fear Dogs Third Sleep / end Eat River Name"),
        ("Letter.Heretic", "@open.close / fact Said Asked Kitchen / claim Claim Plain / fear Knock Priests Few / ask Tell Hide Sing / @close.close"),
        ("Letter.Mason", "open Council Boots Once / fact Stand?Walls Foot?Walls House?!Walls / pride Quarry Corner Father / money Lime Rope / ask Name Rain / close Ladder Goats Sleep"),
        ("Letter.Keeper", "@open.close / fact Left?Left Burned?!Left Key / books Named?Book Cart Mice / self Know?Learned Old?Old Dust / ask Shelf Copy / @close.close"),
        ("Letter.Sky", "@open.report / fact Hair Third Shepherds / claim Reading Returns?Measured / doubt Books Crowd Pray?Devout / ask Record Calm Lamp / @close.report"),
        ("Letter.Debt", "@open.close / fact Lent Purse Year / polite Friend Roof Forget / ask Half Goat Work / ~@aside.close / @close.close"),

        // Before judges
        ("Trial.Heresy", "@open.trial / charge Held Taught / said Laughed Repeat Bread Mother / judge Priest Offer / end Sentence Ropes / @close.trial"),
        ("Trial.Plot", "@open.trial / charge Kill?Kill Depose?Depose / found Letter Given?Given Servant / said Leader Member Silent / end Sentence Kept / @close.trial"),
        ("Trial.Charge", "@open.trial / charge Brought Swore / cause Post?Post Chair?Post Office?Office Throne?Lost Kin?Kin Word?Word Old?!Post+!Office+!Lost+!Kin+!Word / said Denied Witness Cousin / end Adjourned Costs / @close.trial"),

        // Nailed to a gate
        ("Notice.Robbers", "@open.notice / fact Crossing Road / look Voices Horse Scar / pay Silver Goods / @close.notice"),
        ("Notice.Lost", "@open.notice / fact Sack Taken / look Mark Weight Book?Book / pay Silver Quiet / @close.notice"),
        ("Notice.Forbidden", "@open.notice / fact Say Kitchens / leader Shelter?Leader Hear?Leader / pain Fine House Gate / @close.notice"),
        ("Notice.Coin", "@open.notice / fact Same Weigh / pain Refuse Bakers / why War Trust / @close.notice"),
        ("Notice.Water", "@open.notice / fact Draw Boil / rule Beasts Tanners Bucket / pain Fine Neighbour / @close.notice"),
        ("Notice.Plague", "@open.notice / fact Gates Cloth / rule Bury Bells Guests / pain Fine Wall / @close.notice"),
        ("Notice.Missing", "@open.notice / fact Left Wait / look Walk Coat Song / pay Table Bones / @close.notice"),

        // On the road, at the end, and in the margin
        ("Travel.Road", "@open.travel / why Trade?TradeTrip Cart?TradeTrip Pray?Pilgrim Vow?Pilgrim Preach?Mission Visit?VisitTrip Look?Wander / one Farming?1Farming Mining?1Mining Fishing?1Fishing Trade?1Trade Crafts?1Crafts Shrine?1Shrine Military?1Military Plain?1None Hunger?1Hunger Burnt?1Burnt Sick?1Sick"
            + " / two Farming?2Farming Mining?2Mining Fishing?2Fishing Trade?2Trade Crafts?2Crafts Shrine?2Shrine Military?2Military Plain?2None Hunger?2Hunger Burnt?2Burnt Sick?2Sick"
            + " / road Robbers?Robbed Mud Dogs Ferry Company / there Smaller Asked Bed / @close.travel"),
        ("Will.Life", "@open.will / heir House?Heir Tools?Heir+Craft Sword?Heir+Soldier Shop?Heir+Mercantile Books?Heir+Learned Nephews?!Heir / spouse Bed?Married Keys?Married"
            + " / thing Thing?Thing / other Second?Second Even?Second / friend Friend?Friend / soul Bury?Devout Feast Debts Stone?Worldly Dog / @close.will"),
        ("Account.Trade", "@open.account / out Load Weather / margin Robbed?Robbed Sick?Sick Dear?Dear War?War Toll Partner Mule Measure / sum Gain?Up Thin?Up Lesson?Down Shame?Down / @close.account"),
    };

    private static readonly DetMap<string, Slot[]> Parsed = Parse();

    internal static Slot[] Of(string name) => Parsed[name];

    /// <summary>Every passage there is, by its name in the language files.</summary>
    internal static IEnumerable<string> AllKeys()
    {
        foreach ((string name, string lines) in Shared)
            foreach (Line line in Read(name, lines.Split(' '), 0)) yield return line.Key;
        foreach ((string name, string slots) in Cases)
        {
            foreach (string slot in slots.Split(" / "))
            {
                if (slot.Contains('@')) continue;
                string[] words = slot.Split(' ');
                foreach (Line line in Read(name + "." + words[0], words, 1)) yield return line.Key;
            }
        }
    }

    private static DetMap<string, Slot[]> Parse()
    {
        var shared = new DetMap<string, Line[]>(StringComparer.Ordinal);
        foreach ((string name, string lines) in Shared) shared[name] = Read(name, lines.Split(' '), 0);
        var cases = new DetMap<string, Slot[]>(StringComparer.Ordinal);
        foreach ((string name, string slots) in Cases)
        {
            cases[name] = slots.Split(" / ").Select(text =>
            {
                bool maybe = text[0] == '~';
                if (maybe) text = text.Substring(1);
                string[] words = text.Split(' ');
                return new Slot(maybe, text[0] == '@' ? shared[text.Substring(1)] : Read(name + "." + words[0], words, 1));
            }).ToArray();
        }

        return cases;
    }

    private static Line[] Read(string slot, string[] words, int from)
    {
        var lines = new Line[words.Length - from];
        for (int i = from; i < words.Length; i++)
        {
            string[] parts = words[i].Split('?');
            lines[i - from] = new Line(slot + "." + parts[0], parts.Length == 1 ? Array.Empty<string>() : parts[1].Split('+'));
        }

        return lines;
    }
}
