- (void)verify {
  NSArray *commands = @[
    @"tick(true,3,0,0,'light');menu(2);act('try');[innerWidth,innerHeight,pr.offsetWidth,!!dial,document.hidden,src,window.boxes?.portrait?.width,document.body.style.backgroundColor,getComputedStyle(document.body).backgroundColor]",
    @"layout();[dial.open,layoutRoot.querySelector('.panel').offsetWidth,window.boxes?.portrait?.size]",
    @"(()=>{let el=k=>layoutRoot.getElementById('lv-'+k),i=el('opacity-slider');i.value=65;i.oninput();i.onchange();el('undo').click();let was=i.value;el('redo').click();el('save').click();let l=JSON.parse(JSON.stringify(p.layout));ed.load(l);return [was,l.portrait.opacity,window.boxes.portrait.opacity,dial.open]})()",
    @"p.sound=false;p.mode='short';play(true);[video.src,video.muted]",
    @"[playing,video.videoWidth,video.readyState,video.currentTime,video.error?.code||0]",
    @"[video.currentTime,box.style.maskImage,playing]", @"[playing,shade.hidden];",
    @"p.mode='full';play(true);[video.src,video.muted]",
    @"[playing,video.videoWidth,video.readyState,video.currentTime,video.error?.code||0]",
    @"finish(true);set('appearance','dark');menu(1);[night,src,!!p.layout]",
    @"p.appearance='sun';loc('北京',39.9,116.41);menu(0);[forecast.today.length,window.boxes?.meter?.width,window.boxes?.logo?.width]",
    @"closeMenu();[document.hidden,typeof leafSolar,p.voice,!!window.boxes,quiet()]"
  ];
  NSArray *delays = @[ @.4, @.5, @.4, @.3, @1.6, @3.2, @2.0, @.3, @2.0, @.5, @.6, @.5 ];
  if (checks >= commands.count) {
    [NSApp terminate:nil];
    return;
  }
  int step = checks++;
  dispatch_after(
      dispatch_time(DISPATCH_TIME_NOW, [delays[step] doubleValue] * NSEC_PER_SEC),
      dispatch_get_main_queue(), ^{
        [self->web
            evaluateJavaScript:commands[step]
             completionHandler:^(id a, NSError *e) {
               NSLog(@"CHECK %d %@ %@", step, a ?: @"-",
                     e.userInfo[@"WKJavaScriptExceptionMessage"] ?: @"");
               if (step == 0 || step == 1 || step == 9 || step == 10 || step == 11) {
                 dispatch_after(
                     dispatch_time(DISPATCH_TIME_NOW, 200 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                       WKSnapshotConfiguration *conf = [WKSnapshotConfiguration new];
                       conf.snapshotWidth = @1150;
                       [self->web
                           takeSnapshotWithConfiguration:conf
                                       completionHandler:^(NSImage *im, NSError *error) {
                                         if (im) {
                                           NSData *png =
                                               [[NSBitmapImageRep imageRepWithData:im.TIFFRepresentation]
                                                   representationUsingType:NSBitmapImageFileTypePNG
                                                                properties:@{}];
                                           [png
                                               writeToFile:[NSString
                                                               stringWithFormat:@"work/web-%d.png", step]
                                                atomically:YES];
                                         }
                                         [self verify];
                                       }];
                     });
               } else
                 [self verify];
             }];
      });
}
