import React from "react";
import "../styles/ambient-background.css";

export default function AmbientBackground() {
  return (
    <div className="veil-ambient" aria-hidden="true">
      <div className="veil-ambient-light" />

      <svg
        className="veil-ambient-strips veil-ambient-strips--desktop"
        viewBox="0 0 1600 1000"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient
            id="veil-strip-gradient"
            x1="0%"
            y1="100%"
            x2="100%"
            y2="0%"
          >
            <stop offset="0%" stopColor="#312e81" stopOpacity="0" />
            <stop offset="40%" stopColor="#6d28d9" stopOpacity="0.25" />
            <stop offset="75%" stopColor="#8b5cf6" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>

          <filter
            id="veil-strip-blur"
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
          >
            <feGaussianBlur stdDeviation="22" />
          </filter>

          <filter
            id="veil-edge-glow"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>

        {/* Soft blurred ribbon lighting */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient)"
          filter="url(#veil-strip-blur)"
        >
          <path
            d="M 950 240 C 1190 180, 1420 70, 1710 -130"
            strokeWidth="85"
            opacity="0.22"
          />
          <path
            d="M 550 1130 C 940 970, 1200 740, 1710 760"
            strokeWidth="100"
            opacity="0.25"
          />
          <path
            d="M -180 970 C 20 850, 130 820, 350 610"
            strokeWidth="60"
            opacity="0.12"
          />
        </g>

        {/* Translucent ribbon surfaces */}
        <g fill="url(#veil-strip-gradient)">
          <path
            d="M 950 240 C 1190 180, 1420 70, 1710 -130 L 1710 -220 C 1400 10, 1180 120, 950 240 Z"
            opacity="0.07"
          />
          <path
            d="M 550 1130 C 940 970, 1200 740, 1710 760 L 1710 860 C 1220 790, 950 1040, 550 1130 Z"
            opacity="0.09"
          />
        </g>

        {/* Blurred illuminated edges */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient)"
          strokeWidth="5"
          filter="url(#veil-edge-glow)"
          opacity="0.5"
        >
          <path d="M 950 240 C 1190 180, 1420 70, 1710 -130" />
          <path d="M 550 1130 C 940 970, 1200 740, 1710 760" />
        </g>

        {/* Thin, crisp ribbon edges */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient)"
          strokeWidth="1.2"
          opacity="0.7"
        >
          <path d="M 950 240 C 1190 180, 1420 70, 1710 -130" />
          <path d="M 550 1130 C 940 970, 1200 740, 1710 760" />
          <path
            d="M -180 970 C 20 850, 130 820, 350 610"
            opacity="0.45"
          />
        </g>
      </svg>

      <svg
        className="veil-ambient-strips veil-ambient-strips--mobile"
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient
            id="veil-strip-gradient-m"
            x1="0%"
            y1="100%"
            x2="100%"
            y2="0%"
          >
            <stop offset="0%" stopColor="#312e81" stopOpacity="0" />
            <stop offset="40%" stopColor="#6d28d9" stopOpacity="0.25" />
            <stop offset="75%" stopColor="#8b5cf6" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>

          <filter
            id="veil-strip-blur-m"
            x="-30%"
            y="-30%"
            width="160%"
            height="160%"
          >
            <feGaussianBlur stdDeviation="16" />
          </filter>

          <filter
            id="veil-edge-glow-m"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            <feGaussianBlur stdDeviation="2.5" />
          </filter>
        </defs>

        {/* Soft blurred ribbon lighting */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient-m)"
          filter="url(#veil-strip-blur-m)"
        >
          <path
            d="M 180 160 C 260 120, 340 70, 440 -30"
            strokeWidth="44"
            opacity="0.22"
          />
          <path
            d="M 100 720 C 240 650, 340 570, 440 470"
            strokeWidth="52"
            opacity="0.24"
          />
        </g>

        {/* Translucent ribbon surfaces */}
        <g fill="url(#veil-strip-gradient-m)">
          <path
            d="M 180 160 C 260 120, 340 70, 440 -30 L 440 -90 C 330 20, 250 85, 180 160 Z"
            opacity="0.07"
          />
          <path
            d="M 100 720 C 240 650, 340 570, 440 470 L 440 540 C 330 620, 225 690, 100 720 Z"
            opacity="0.08"
          />
        </g>

        {/* Blurred illuminated edges */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient-m)"
          strokeWidth="4"
          filter="url(#veil-edge-glow-m)"
          opacity="0.48"
        >
          <path d="M 180 160 C 260 120, 340 70, 440 -30" />
          <path d="M 100 720 C 240 650, 340 570, 440 470" />
        </g>

        {/* Thin, crisp ribbon edges */}
        <g
          fill="none"
          stroke="url(#veil-strip-gradient-m)"
          strokeWidth="1"
          opacity="0.7"
        >
          <path d="M 180 160 C 260 120, 340 70, 440 -30" />
          <path d="M 100 720 C 240 650, 340 570, 440 470" />
        </g>
      </svg>

      <div className="veil-ambient-vignette" />
    </div>
  );
}
