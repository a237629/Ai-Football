import { MANUAL_TEAM_TRANSLATIONS } from "./team-translation.library";

export const LEAGUE_TRANSLATIONS: Record<string, string> = {
  "Premier League": "英超", Championship: "英冠", "La Liga": "西甲", "La Liga 2": "西乙", Bundesliga: "德甲", "2. Bundesliga": "德乙",
  "Serie A": "意甲", "Serie B": "意乙", "Ligue 1": "法甲", "Ligue 2": "法乙", "UEFA Champions League": "欧冠",
  "UEFA Europa League": "欧联杯", "UEFA Europa Conference League": "欧协联", Eredivisie: "荷甲", "Primeira Liga": "葡超",
  "J1 League": "日职联", "K League 1": "韩K联", "Chinese Super League": "中超", "Major League Soccer": "美职联",
  Allsvenskan: "瑞典超", Superettan: "瑞典甲", Eliteserien: "挪威超", "1. Division": "挪威甲", Veikkausliiga: "芬兰超",
  Superliga: "丹麦超", "Liga Profesional Argentina": "阿甲", "A-League": "澳超", "Super League": "瑞士超",
};

export const TEAM_TRANSLATIONS: Record<string, string> = {
  ...MANUAL_TEAM_TRANSLATIONS,
  "Manchester City": "曼彻斯特城", "Manchester United": "曼彻斯特联", Liverpool: "利物浦", Arsenal: "阿森纳", Chelsea: "切尔西", Tottenham: "热刺",
  "Tottenham Hotspur": "热刺", "Real Madrid": "皇家马德里", Barcelona: "巴塞罗那", "Atletico Madrid": "马德里竞技",
  "Bayern Munich": "拜仁慕尼黑", Dortmund: "多特蒙德", "Borussia Dortmund": "多特蒙德", Inter: "国际米兰", "Inter Milan": "国际米兰",
  "AC Milan": "AC米兰", Milan: "AC米兰", Juventus: "尤文图斯", "Paris Saint Germain": "巴黎圣日耳曼", "Paris Saint-Germain": "巴黎圣日耳曼",
  "Maccabi Tel Aviv": "特拉维夫马卡比", "CSKA Sofia": "索非亚中央陆军", Jagiellonia: "乔治罗尼亚", Rangers: "格拉斯哥流浪者",
  "HJK Helsinki": "赫尔辛基", Motherwell: "马瑟韦尔", "FC Noah": "诺亚FC", "FC Sion": "锡永",
  Ajax: "阿贾克斯", PSV: "埃因霍温", Feyenoord: "费耶诺德", Benfica: "本菲卡", Porto: "波尔图", "Sporting CP": "葡萄牙体育",
  "Club Brugge KV": "布鲁日", Anderlecht: "安德莱赫特", Salzburg: "萨尔茨堡红牛", "Rapid Vienna": "维也纳快速", "Sturm Graz": "格拉茨风暴",
  Basel: "巴塞尔", "BSC Young Boys": "伯尔尼年轻人", Zurich: "苏黎世", Celtic: "凯尔特人", Hearts: "哈茨", Aberdeen: "阿伯丁",
  "FC Copenhagen": "哥本哈根", Brondby: "布隆德比", "FC Midtjylland": "中日德兰",
};
