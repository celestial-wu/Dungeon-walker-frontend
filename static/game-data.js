(() => {
  "use strict";
  window.DUNGEON_GAME_DATA = {
    locations: [
      { id: "camp", name: "冒险者营地", region: "寇托斯山脉", level: 1, description: "篝火照亮山道尽头的营地。向导的地图标出河谷小径、石桥和断塔。", risk: "低", minutes: 10 },
      { id: "river", name: "寇托斯河谷", region: "寇托斯山脉", level: 1, description: "浅滩沿岸散落着被洪水冲来的旧物，断塔的钟声从河谷北侧传来。", risk: "中", minutes: 30 },
      { id: "tower", name: "山脊断塔", region: "寇托斯山脉", level: 2, description: "坍塌的石塔立在狭窄山脊上，墙缝里留着古老的符号。", risk: "高", minutes: 60 },
      { id: "harbor", name: "艾巴萨罗姆港区", region: "艾巴萨罗姆", level: 1, description: "内海港口商船云集，仓库、集市和冒险者公会都近在咫尺。", risk: "低", minutes: 45 }
    ],
    quests: [{ id: "bell", title: "失踪的铜钟", description: "调查断塔附近反复出现的钟声。", objective: "探索寇托斯河谷", rewardExperience: 80, rewardGold: 5 }],
    explorationResults: [
      { type: "reward", message: "你在河滩碎石间找到一枚旧铜币。", item: "old-coin", experience: 12 },
      { type: "combat", message: "一只巨鼠从石缝里窜出。你击退了它，受了 2 点擦伤。", damage: 2, experience: 25, detail: "先攻检定 d20（12）+ 熟练加值。攻击命中，造成 2 点伤害。" },
      { type: "rumor", message: "你在一间废屋里发现关于失踪铜钟的残页线索。", item: "field-notes", experience: 10, questProgress: true },
      { type: "story", message: "你沿河谷搜寻一圈，没有找到值得带走的东西。" },
      { type: "reward", message: "一只旧布袋里装着几枚银币。", silver: 7, experience: 8 },
      { type: "warning", message: "石桥附近传来不祥的刮擦声，你谨慎地绕路返回。" },
      { type: "system", message: "你找到一条藏在松林后的猎人小径，地图上新增了探索标记。", experience: 15 }
    ],
    rumors: ["守桥人说，断塔的铜钟早在三十年前就被人抬走了。", "码头工人提起河谷废屋的灯火总在午夜亮起。", "旧地图上标注的猎人小径最近又有人走过。"],
    messages: [
      { id: "welcome", title: "欢迎来到冒险者营地", body: "你的地图和装备已经整理妥当。祝旅途平安。", read: false },
      { id: "guild", title: "冒险者公会简报", body: "公会正在收集关于断塔钟声的目击报告。", read: false }
    ]
  };
})();
