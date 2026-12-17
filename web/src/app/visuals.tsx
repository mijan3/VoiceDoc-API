const paths = {
  wave: "M2 10v4m5-9v14m5-17v20m5-16v12m5-8v4",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  form: "M7 4H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2 M8 2h8v4H8z M7 11h.1m4 0h6M7 16h.1m4 0h6",
  mic: "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6",
  review: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8.5 14.5l2.5 2.5 5-5",
  check: "M4 12.5 9.5 18 20 6",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0z M16 16l5 5",
  send: "M2 10 22 2l-6 20-5-8-9-4z M11 14 22 2",
  exit: "M10 3H4v18h6m-1-9h13m-5-5 5 5-5 5",
  alert: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0z M12 7v6m0 4v.1",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" className="vd-icon" viewBox="0 0 24 24" width="24" height="24"
      fill="none" stroke="currentColor" strokeWidth={name === "wave" ? 2.8 : 1.8}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function BrandMark() {
  return <span className="vd-mark" aria-hidden="true"><Icon name="wave" /></span>;
}

// A static illustration of a voice note and the corresponding sales record.
export function RecordExample() {
  const levels = [
    5, 12, 22, 9, 16, 30, 41, 24, 12, 19, 9, 5, 13, 25, 17, 32, 46, 36,
    18, 9, 13, 7, 11, 21, 30, 14, 8, 17, 31, 42, 25, 34, 17, 9, 5, 11,
    18, 32, 22, 12, 27, 39, 24, 14, 7, 12, 5, 9, 4,
  ];
  return (
    <div className="vd-scene" aria-hidden="true">
      <svg className="vd-ribbons" viewBox="0 0 800 420" fill="none">
        <defs>
          <linearGradient id="ribbon">
            <stop stopColor="#20edbd" stopOpacity="0" />
            <stop offset=".23" stopColor="#20edbd" />
            <stop offset=".68" stopColor="#50cfff" />
            <stop offset="1" stopColor="#817bff" stopOpacity=".1" />
          </linearGradient>
        </defs>
        <g stroke="url(#ribbon)" strokeWidth="1">
          {Array.from({ length: 36 }, (_, i) => (
            <path key={i} d={`M0 ${190 + i * 3} C185 ${125 - 4 * i} 155 ${480 - 7 * i} 360 ${250 + i} S570 ${-115 + 11 * i} 800 ${202 - i * 4}`} />
          ))}
        </g>
      </svg>
      <div className="vd-note">
        <div className="vd-note-title"><Icon name="mic" />Voice note<time>00:12</time></div>
        <svg viewBox="0 0 292 50" fill="currentColor">
          {levels.map((height, i) => (
            <rect key={i} x={i * 6} y={(50 - height) / 2} width="3.5" height={height} rx="1.75" />
          ))}
        </svg>
      </div>
      <div className="vd-connector"><Icon name="arrow" /></div>
      <div className="vd-record">
        <div className="vd-record-title">
          <Icon name="review" />Sales record
          <span><Icon name="check" />Verified</span>
        </div>
        <dl>
          <div><dt>Customer</dt><dd>Rahim Store</dd></div>
          <div><dt>Quantity</dt><dd>5 bags of rice</dd></div>
          <div><dt>Total</dt><dd>৳3,450</dd></div>
        </dl>
      </div>
    </div>
  );
}
