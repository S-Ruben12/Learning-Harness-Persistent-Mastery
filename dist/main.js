import {mountGraphView} from './assets/graph-view.js';

export function activate(ctx) {
  ctx.registerView({id:'mastery',name:'Mastery',mount:(container,signal)=>mountGraphView(ctx,container,signal)});
  ctx.registerAction({id:'open',name:'Open Mastery',run:()=>ctx.app.openView('mastery')});
  ctx.placeAction({id:'sidebar-open',actionId:'open',location:'sidebar'});
  ctx.placeAction({id:'graph-open',actionId:'open',location:'graph'});
}
