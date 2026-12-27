interface TutorialProps {
  onDismiss: () => void;
  onTrySample: () => void;
}

export function Tutorial({ onDismiss, onTrySample }: TutorialProps) {
  return (
    <section class="panel tutorial" id="tutorial" aria-labelledby="tutorial-title">
      <h2 id="tutorial-title">30 秒上手</h2>
      <ol class="tutorial-steps">
        <li>
          <strong>滑一滑</strong>：手指在图上滑动，音高跟着数值高低走，左右声道跟着位置走；
          折线图经过数据点时会连续滑音。
        </li>
        <li>
          <strong>停一停</strong>：停住一小会儿，读出当前点（哪个类目、多少、多有把握）。
        </li>
        <li>
          <strong>点一下</strong>：轻点（或按空格）钉住这个点；再点一次取消。
        </li>
      </ol>
      <p class="note">
        两种手势也能换模式：双指左右滑切换「概览 / 探索 / 提问 / 核验」，双指下滑跳到「最近」。
        键盘可用方向键选点、空格朗读、Tab 走控件。
      </p>
      <div class="toolbar">
        <button type="button" class="action primary small" onClick={onTrySample}>
          试听示例（柱状图）
        </button>
        <button type="button" class="action small" onClick={onDismiss}>
          知道了
        </button>
      </div>
    </section>
  );
}
