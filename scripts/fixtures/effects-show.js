'use strict';

const scene = (id, options) => ({
  id, name: id, background: 'backgrounds/blue-stage.png', ...options
});
const clock = (...anchors) => ({
  x: 938 / 1880, y: .4, radiusX: .05, radiusY: .07,
  anchors: anchors.map(([cueId, minutes]) => ({ cueId, minutes }))
});
const cue = (id, scene, options) => ({
  id, scene, actor: '배우 A', chinese: '请进。', pronunciation: 'Qǐng jìn.',
  subtitle: '들어오세요.', action: '', ...options
});
const visual = {
  actor: '', chinese: '', pronunciation: '', subtitle: '', backgroundOnly: true
};
const blackout = { ...visual, blackout: true };
const portal = (windowPhase, destination) => ({
  effect: 'portal', windowPhase, portalDestinationScene: destination
});

module.exports = {
  title: '무대 효과 테스트',
  scenes: [
    scene('scene-0', { atmosphere: 'clouds', window: { x: .3, y: .2, width: .4, height: .4 } }),
    scene('scene-1'),
    scene('scene-2', { atmosphere: 'water', clock: clock([58, 590], [66, 600], [67, 600], [101, 660]) }),
    scene('scene-3', { remainingHours: 49, clock: clock([104, 660], [153, 1080]) }),
    scene('scene-3-1', { atmosphere: 'dim', clock: clock([156, 1080]) }),
    scene('scene-4', { atmosphere: 'firelight', campfire: true }),
    scene('scene-5', { atmosphere: 'gull', beachWaves: true, remainingHours: 28 }),
    scene('scene-6', { atmosphere: 'stars', campfire: true }),
    scene('scene-7', { atmosphere: 'chime', clock: clock([354, 660], [355, 660], [381, 720], [382, 720]) }),
    scene('scene-8')
  ],
  cues: [
    cue(1, 'scene-0'),
    cue(2, 'scene-0', { ...visual, effect: 'window-open' }),
    cue(3, 'scene-0', { ...visual, effect: 'window-close' }),
    cue(4, 'scene-0', blackout),
    cue(10, 'scene-1'),
    cue(11, 'scene-1', { backgroundBrightness: .3 }),
    cue(12, 'scene-1', portal('closed', 'scene-2')),
    cue(13, 'scene-1', portal('enter', 'scene-2')),
    cue(14, 'scene-1', blackout),
    cue(58, 'scene-2'),
    cue(65, 'scene-2'),
    cue(66, 'scene-2', visual),
    cue(67, 'scene-2'),
    cue(68, 'scene-2'),
    cue(101, 'scene-2'),
    cue(104, 'scene-3'),
    cue(129, 'scene-3'),
    cue(153, 'scene-3'),
    cue(154, 'scene-3', blackout),
    cue(156, 'scene-3-1', { backgroundBrightness: .5 }),
    cue(165, 'scene-3-1'),
    cue(168, 'scene-4'),
    cue(169, 'scene-4'),
    cue(246, 'scene-4', blackout),
    cue(248, 'scene-5'),
    cue(295, 'scene-6', { remainingHours: 17 }),
    cue(296, 'scene-6', { remainingHours: 17 }),
    cue(297, 'scene-6', { remainingHours: 17 }),
    cue(298, 'scene-6', { remainingHours: 17 }),
    cue(299, 'scene-6', { remainingHours: 17 }),
    cue(300, 'scene-6'),
    cue(320, 'scene-6'),
    cue(350, 'scene-7'),
    cue(353, 'scene-7'),
    cue(354, 'scene-7', visual),
    cue(355, 'scene-7'),
    cue(379, 'scene-7'),
    cue(381, 'scene-7', visual),
    cue(382, 'scene-7'),
    cue(397, 'scene-7', { ...portal('closed', 'scene-8'), subtitle: '안녕히 가세요.' }),
    cue(398, 'scene-7', { ...visual, ...portal('enter', 'scene-8') }),
    cue(399, 'scene-7', blackout),
    cue(400, 'scene-8', visual)
  ]
};
