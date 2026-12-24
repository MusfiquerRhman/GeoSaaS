// Original sunrise illustration. All coordinates are in the poster's viewBox.
export function Landscape() {
  return (
    <div className="landscape" aria-hidden="true">
      <svg
        viewBox="0 0 760 920"
        preserveAspectRatio="xMidYMid slice"
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor="#39b5bb" />
            <stop offset=".40" stopColor="#afded0" />
            <stop offset=".66" stopColor="#ffe7b6" />
          </linearGradient>
          <radialGradient id="glow">
            <stop stopColor="#fffbc4" stopOpacity=".96" />
            <stop offset="1" stopColor="#fff5c4" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="water" x2="0" y2="1">
            <stop stopColor="#c8e9ca" />
            <stop offset=".45" stopColor="#67c4bd" />
            <stop offset="1" stopColor="#248793" />
          </linearGradient>
          <linearGradient id="ridge" x2="0" y2="1">
            <stop stopColor="#198b91" />
            <stop offset="1" stopColor="#096378" />
          </linearGradient>
          <linearGradient id="bank" x2="0" y2="1">
            <stop stopColor="#08516a" />
            <stop offset="1" stopColor="#002e4c" />
          </linearGradient>
          <linearGradient id="sun" x2="0" y2="1">
            <stop stopColor="#fff7ce" />
            <stop offset="1" stopColor="#ffcc82" />
          </linearGradient>
          <filter id="grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency=".67"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <path id="bird" d="M0 0Q11 -3 17 5Q21 -6 33 -9Q22 -2 18 10Q12 2 0 0Z" />
          <path
            id="pine"
            d="M0 0L-6 21L-3 20L-11 34L-6 32L-15 48L-8 46L-19 63L-11 60L-24 80L-3 75L-2 100H2L3 75L23 80L11 60L18 64L7 46L15 49L6 32L10 34L3 20L6 22Z"
          />
        </defs>
        <path fill="url(#sky)" d="M0 0H760V920H0Z" />
        <circle cx="443" cy="386" r="390" fill="url(#glow)" />
        <g stroke="#fff9d0" strokeWidth="1" opacity=".42" fill="none">
          {[148, 192, 245, 309].map((r) => (
            <circle key={r} cx="443" cy="386" r={r} />
          ))}
        </g>
        <circle cx="443" cy="386" r="112" fill="url(#sun)" />
        <g fill="#fff9db" opacity=".49">
          <path d="M0 250Q61 236 90 254Q159 247 187 261L256 266H0ZM523 302Q580 291 604 296Q633 276 685 291L760 290V306H523Z" />
          <path d="M0 351L222 359L70 365H0ZM491 372L760 361V377L491 375Z" />
        </g>
        <g fill="#0b5166">
          <use href="#bird" transform="translate(266 226) rotate(4)" />
          <use href="#bird" transform="translate(219 205) scale(.68) rotate(-6)" />
          <use href="#bird" transform="translate(326 180) scale(.85) rotate(10)" />
          <use href="#bird" transform="translate(310 256) scale(.46)" />
        </g>
        <path
          d="M0 408L125 397L213 428L329 406L389 429L470 405L494 410L598 357L635 365L710 327L760 342V640H0Z"
          fill="#91c6b3"
        />
        <path
          d="M0 345L80 374L144 414L192 424L253 459L324 468L410 493L513 477L634 426L690 438L760 446V630H0Z"
          fill="#57aea7"
        />
        <path d="M0 405Q78 403 135 454T274 508L368 540L510 533L760 501V640H0Z" fill="#2a9897" />
        <path
          d="M760 391L696 407L645 450L588 467L546 495L483 510L401 541L304 552L760 601Z"
          fill="#368e91"
        />
        <path fill="url(#water)" d="M0 540H760V920H0Z" />
        <g fill="#fff1b7" opacity=".75">
          {Array.from({ length: 26 }, (_, i) => (
            <ellipse
              key={i}
              cx={435 + Math.sin(i * 14) * 34}
              cy={545 + i * 6}
              rx={14 + Math.cos(i * 6.6) * 12 + i * 0.4}
              ry={1.35}
            />
          ))}
        </g>
        <path d="M0 448Q94 475 159 531Q203 565 354 581Q241 599 0 590Z" fill="url(#ridge)" />
        <path d="M760 460Q679 479 620 545Q575 581 489 600Q551 624 760 614Z" fill="#117c82" />
        {Array.from({ length: 70 }, (_, i) => (
          <use
            key={i}
            href="#pine"
            fill="#127980"
            transform={`translate(${610 + i * 2.5} ${560 - i * 1.46}) scale(${0.19 + Math.sin(i * 17) * 0.09})`}
          />
        ))}
        <path d="M0 538Q114 578 185 637Q236 670 423 708Q257 721 0 697Z" fill="#07637a" />
        <path d="M760 581Q650 620 580 683Q526 726 325 754L760 827Z" fill="#096474" />
        <g fill="#fcdb9c" opacity=".67">
          <path d="M391 637h111l-78 3zM306 658h88l-21 2zM420 683h74l-19 2zM256 615h86l-49 2z" />
        </g>
        <g fill="#043f56">
          <path d="M438 646h74l-19 7h-40zM474 596v47h-34z" />
          <path fill="#fff2ca" d="M478 605l24 38h-24z" />
        </g>
        <path d="M0 684L194 756L363 799L574 752L760 646V920H0Z" fill="url(#bank)" />
        {Array.from({ length: 97 }, (_, i) => {
          const x = i * 8;
          const h = 0.42 + Math.abs(x - 360) * 0.0015 + Math.sin(i * 4.7) * 0.32;
          return (
            <use
              key={i}
              href="#pine"
              fill="#064c61"
              transform={`translate(${x} ${829 - Math.abs(x - 360) * 0.32 - h * 90}) scale(${h})`}
            />
          );
        })}
        <path d="M0 692Q204 819 350 829Q573 841 760 715V920H0Z" fill="#003652" />
        {Array.from({ length: 38 }, (_, i) => {
          const x = i < 19 ? i * 12 : 760 - (i - 19) * 11;
          const h = 2.05 - Math.min(x, 760 - x) * 0.007 + Math.sin(i * 27) * 0.55;
          return (
            <use
              key={i}
              href="#pine"
              fill="#002e48"
              transform={`translate(${x} ${841 - h * 122}) scale(${h * 1.22})`}
            />
          );
        })}
        <path d="M0 782Q235 916 482 855Q669 818 760 784V920H0Z" fill="#002e48" />
        <path
          d="M0 0H760V920H0Z"
          filter="url(#grain)"
          opacity=".09"
          style={{ mixBlendMode: "multiply" }}
        />
      </svg>
    </div>
  );
}
