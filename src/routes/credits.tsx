import { createFileRoute } from "@tanstack/react-router";
import { Shell, textLink } from "@/components/Shell";
import { pageHead } from "@/lib/head";
import { useLang, tx } from "@/integration/lang";
import { WindowCard, VERSION_LABEL } from "@/integration/ui";

export const Route = createFileRoute("/credits")({
  head: pageHead("Credits · UCL East", "Authorship and credits for UCL East V3 Final Integration."),
  component: Credits,
});

function Credits() {
  const { zh } = useLang();
  return (
    <Shell tabs>
      <h1 className="text-3xl font-extrabold text-primary">{tx(zh, "Credits", "致谢与署名")}</h1>
      <p className="text-muted-foreground">{VERSION_LABEL} · Team 6 · {tx(zh, "UCL coursework prototype", "UCL 课程原型")}</p>

      <WindowCard title={tx(zh, "Play · UCL East: A First-Person Day (V3)", "体验 · UCL East 第一人称的一天（V3）")} bodyClass="space-y-2 p-4 text-sm">
        <p>{tx(zh, "Game, scenes, interface, audio and accessibility settings by Pan (V3). Bedroom prologue and window-card style follow Dani's storyboards. Guide content comes from the UCL East guide used in V3.", "游戏、场景、界面、音频与无障碍设置由 Pan 制作（V3）。卧室序章与窗口卡片样式参照 Dani 的故事板。指南内容来自 V3 使用的 UCL East 指南。")}</p>
        <p className="rounded-xl border-2 border-dashed border-primary bg-[var(--orange-soft)] p-2 font-bold">{tx(zh, "Coursework-only notice: the pre-generated voice clips use macOS system voices for coursework and internal demonstrations only. Check licensing or replace them before any public release.", "仅限课程使用：预生成的语音片段使用 macOS 系统语音，仅用于课程与内部演示。公开发布前须核实授权或替换。")}</p>
        <a className={textLink} href="/play/CREDITS.md">{tx(zh, "Full audio and voice credits (CREDITS.md)", "完整音频与语音署名（CREDITS.md）")}</a>
      </WindowCard>

      <WindowCard title={tx(zh, "Sensory Map & Community · Neuro Nook", "感官地图与社区 · Neuro Nook")} bodyClass="space-y-2 p-4 text-sm">
        <p>{tx(zh, "Sensory Map, route planning, condition reporting, community posts and replies by Tony (Neuro Nook, branch dev/phase-2, built with Lovable and TanStack).", "感官地图、路线规划、状况反馈、社区帖子与回复由 Tony 制作（Neuro Nook，dev/phase-2 分支，使用 Lovable 与 TanStack 构建）。")}</p>
        <p>{tx(zh, "Community posts are demonstration content written by the team, not student testimonials. Sensory ratings and walking times are illustrative.", "社区帖子是团队撰写的演示内容，并非学生证言。感官评分与步行时间仅作示意。")}</p>
        <p>{tx(zh, "Map data © OpenStreetMap contributors · tiles by OpenFreeMap · rendered with MapLibre GL.", "地图数据 © OpenStreetMap 贡献者 · 瓦片来自 OpenFreeMap · 使用 MapLibre GL 渲染。")}</p>
      </WindowCard>

      <WindowCard title={tx(zh, "Integration", "整合")} bodyClass="space-y-2 p-4 text-sm">
        <p>{tx(zh, "V3 Final Integration joins the guide, the V3 game, the Sensory Map and the Community in one app, using V3's visual language. Icons: Lucide (ISC licence).", "V3 Final Integration 将指南、V3 游戏、感官地图与社区整合为一个应用，并沿用 V3 的视觉语言。图标：Lucide（ISC 许可）。")}</p>
        <p>{tx(zh, "This prototype has not completed co-design or user validation with autistic participants. Its audiovisual effects are designed representations, not a reproduction of a universal autistic experience.", "本原型尚未完成与自闭症参与者的共同设计或用户验证。其视听效果是设计化的表现，并非对普遍自闭症体验的再现。")}</p>
      </WindowCard>
    </Shell>
  );
}
