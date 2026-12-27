import type { RecentRecord } from "../history";

interface HistoryPanelProps {
  records: RecentRecord[];
  onOpen: (record: RecentRecord) => void;
}

const TYPE_LABEL: Record<string, string> = {
  bar: "柱状图",
  line: "折线图",
  pie: "饼图",
  unknown: "图表",
};

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString("zh-CN", { hour12: false });
  } catch {
    return "";
  }
}

export function HistoryPanel({ records, onOpen }: HistoryPanelProps) {
  return (
    <section class="panel" id="recent-panel" aria-labelledby="recent-title">
      <h2 id="recent-title">最近</h2>
      <p class="note">仅保存在本机浏览器，最多 20 条，可随时在设置里清空。</p>
      {records.length === 0 ? (
        <p class="hint">还没有记录。识别一张图后，会出现在这里。</p>
      ) : (
        <ul class="recent-list">
          {records.map((record) => (
            <li key={record.id}>
              <button type="button" class="recent-item" onClick={() => onOpen(record)}>
                {record.thumbnail ? (
                  <img src={record.thumbnail} alt="" class="recent-thumb" />
                ) : (
                  <span class="recent-thumb placeholder" aria-hidden="true" />
                )}
                <span class="recent-text">
                  <strong>{record.title}</strong>
                  <span class="muted">
                    {TYPE_LABEL[record.chartType] ?? record.chartType} ·{" "}
                    {formatTime(record.createdAt)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
