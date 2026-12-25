export const F = (id, type, label, options, width = 'full') => ({ id, type, label, options: options || [], width, required: false });
export const DEFAULT = [
  F('alliance','buttons','Alliance',['Red','Blue'],'half'),
  F('start','dropdown','Starting position',['Trench L','Trench R','Bump L','Bump R','Center'],'half'),
  F('autoFuel','counter','Auto fuel scored',null,'half'),
  F('autoClimb','buttons','Auto climb',['No climb','Failed','L1'],'half'),
  F('cycleFuel','number','Fuel per cycle',null,'half'),
  F('cycles','counter','Cycles per match',null,'half'),
  F('defense','rating','Defense (1 none, 5 shut down)'),
  F('endgame','buttons','Endgame',['None','Failed','L1','L2','L3']),
  F('broke','yesno','Broke down?'),
  F('notes','paragraph','Notes'),
  F('photo','photo','Photo')
];
export const TYPES = { heading:'Section title', divider:'Divider', text:'Short answer', paragraph:'Paragraph', number:'Number', counter:'Counter', dropdown:'Dropdown', buttons:'Multiple choice', checks:'Checkboxes', yesno:'Yes / No', timer:'Stopwatch', rating:'1–5 rating', slider:'Slider 0–10', photo:'Photo' };
export const HASOPT = ['dropdown','buttons','checks'], LAYOUT = ['heading','divider'];
