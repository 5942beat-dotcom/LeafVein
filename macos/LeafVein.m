#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#import <WebKit/WebKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreLocation/CoreLocation.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#define D NSUserDefaults.standardUserDefaults
#define WS NSWorkspace.sharedWorkspace
#define FM NSFileManager.defaultManager
static NSString *pythonPath;
#define COD @"com.openai.codex"
static NSString *dir(void) {
#ifdef LV_TEST
  NSString *temp = NSProcessInfo.processInfo.environment[@"LV_TEST_HOME"];
  if (temp)
    return [temp stringByAppendingString:@"/Library/Application Support/LeafVeinMacPreview/0.4.3-p1"];
#endif
  return [NSHomeDirectory()
      stringByAppendingString:@"/Library/Application Support/LeafVeinMacPreview/0.4.3-p1"];
}
static NSString *path(NSString *n) { return [dir() stringByAppendingPathComponent:n]; }
static NSString *json(id x) {
  return [[NSString alloc]
      initWithData:[NSJSONSerialization dataWithJSONObject:x
                                                   options:NSJSONWritingFragmentsAllowed
                                                     error:nil]
          encoding:NSUTF8StringEncoding];
}
static NSTask *python(NSString *file, NSArray *args) {
  NSTask *t = [NSTask new];
  t.executableURL = [NSURL fileURLWithPath:pythonPath];
  t.arguments = [@[ @"-I", @"-B", [NSBundle.mainBundle pathForResource:file ofType:@"py"] ]
      arrayByAddingObjectsFromArray:args];
  return t;
}
#include "setup.h"
@interface LVPanel : NSPanel
@end
@implementation LVPanel
- (BOOL)canBecomeKeyWindow {
  return !self.ignoresMouseEvents;
}
@end
static LVPanel *panel(BOOL click) {
  LVPanel *p = [[LVPanel alloc]
      initWithContentRect:NSMakeRect(0, 0, 46, 32)
                styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                  backing:NSBackingStoreBuffered
                    defer:NO];
  p.backgroundColor = NSColor.clearColor;
  p.opaque = NO;
  p.hasShadow = NO;
  p.hidesOnDeactivate = NO;
  p.level = NSFloatingWindowLevel;
  p.ignoresMouseEvents = !click;
  p.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
                         NSWindowCollectionBehaviorFullScreenAuxiliary |
                         NSWindowCollectionBehaviorIgnoresCycle;
  p.animationBehavior = NSWindowAnimationBehaviorNone;
  p.releasedWhenClosed = NO;
  p.movable = NO;
  return p;
}
@interface Leaf : NSObject <NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler,
                            CLLocationManagerDelegate>
@end
@implementation Leaf {
  WKWebView *web;
  LVPanel *board, *handle;
  NSStatusItem *item;
  NSButton *button;
  NSTask *watcher;
  NSFileHandle *send, *receive;
  NSMutableData *buffer;
  BOOL pollPending, ready, testing, usingUI, wasFront, browsing, wasDark;
  EventHotKeyRef hot;
  NSString *mode;
  NSArray *sizes;
  NSDictionary *cfg;
  AVAudioPlayer *player;
  NSTask *alertPlayer;
  NSMutableArray *alerts;
  BOOL statusReady, statusFailed;
  double lastRestart;
  CLLocationManager *loc;
  double lastPoll;
  NSRunningApplication *codex;
  pid_t opened;
  dispatch_queue_t writes;
  int checks;
}
- (void)js:(NSString *)s {
  [web evaluateJavaScript:s
        completionHandler:^(id result, NSError *err) {
          if (err && [err code] != 5)
            NSLog(@"Leaf Web %@",
                  err.userInfo[@"WKJavaScriptExceptionMessage"] ?: err.localizedDescription);
        }];
}
- (void)run:(NSString *)func args:(NSArray *)a {
  [self js:[NSString stringWithFormat:@"%@(...%@);void 0", func, json(a)]];
}
- (void)hint:(NSString *)s {
  [self run:@"note" args:@[ s ]];
}
- (void)trace:(NSString *)line {
  if (testing)
    return;
  NSString *log = [[dir() stringByDeletingLastPathComponent]
      stringByAppendingPathComponent:@"notification.log"];
  NSString *s = [NSString stringWithFormat:@"%@ %@\n", [NSDate date], line];
  NSData *data = [s dataUsingEncoding:NSUTF8StringEncoding];
  @try {
    if (![FM fileExistsAtPath:log] || [FM attributesOfItemAtPath:log error:nil].fileSize > 32768) {
      [data writeToFile:log atomically:YES];
      return;
    }
    NSFileHandle *f = [NSFileHandle fileHandleForWritingAtPath:log];
    [f seekToEndOfFile];
    [f writeData:data];
    [f closeFile];
  } @catch (NSException *e) {
    // A logging failure must not block playback.
  }
}
- (BOOL)quietNow {
  if ([cfg[@"pause"] doubleValue] > NSDate.date.timeIntervalSince1970 * 1000)
    return YES;
  if (![cfg[@"dnd"] boolValue])
    return NO;
  NSDateComponents *c =
      [NSCalendar.currentCalendar components:NSCalendarUnitHour | NSCalendarUnitMinute
                                    fromDate:NSDate.date];
  NSString *now = [NSString stringWithFormat:@"%02ld:%02ld", (long)c.hour, (long)c.minute];
  NSString *a = cfg[@"start"] ?: @"22:00", *b = cfg[@"end"] ?: @"08:00";
  BOOL after = [now compare:a] != NSOrderedAscending,
       before = [now compare:b] == NSOrderedAscending;
  return [a compare:b] == NSOrderedDescending ? (after || before) : (after && before);
}
- (void)startNextAlert {
  if (alertPlayer || !alerts.count)
    return;
  NSArray *event = alerts.firstObject;
  [alerts removeObjectAtIndex:0];
  if ([event[3] isEqual:@"automatic"] &&
      (![cfg[@"task"] boolValue] || [cfg[@"hide"] boolValue] || [self quietNow])) {
    [self trace:@"skip queued alert"];
    [self startNextAlert];
    return;
  }
  NSString *kind = event[0], *lang = event[1];
  NSString *part = [lang isEqual:@"ja"] ? @"" : [lang stringByAppendingString:@"/"];
  unsigned count = [kind isEqual:@"complete"] ? 2 : ([lang isEqual:@"zh"] ? 3 : 1);
  NSString *stem = [NSString
      stringWithFormat:@"audio/completion/%@%@-0%u", part, kind, 1 + arc4random_uniform(count)];
  NSString *file = path([stem stringByAppendingPathExtension:@"wav"]);
  if (![FM isReadableFileAtPath:file])
    file = path([stem stringByAppendingPathExtension:@"mp3"]);
  NSTask *t = [NSTask new];
  t.executableURL = [NSURL fileURLWithPath:@"/usr/bin/afplay"];
  t.arguments = @[ @"-v", [event[2] stringValue], file ];
  t.standardInput = NSFileHandle.fileHandleWithNullDevice;
  t.standardError = NSFileHandle.fileHandleWithNullDevice;
  double start = NSProcessInfo.processInfo.systemUptime;
  t.terminationHandler = ^(NSTask *done) {
    dispatch_async(dispatch_get_main_queue(), ^{
      if (self->alertPlayer != done)
        return;
      self->alertPlayer = nil;
      double elapsed = NSProcessInfo.processInfo.systemUptime - start;
      [self trace:[NSString stringWithFormat:@"afplay exit=%d elapsed=%.2fs",
                                             done.terminationStatus, elapsed]];
      if (done.terminationStatus && self->ready)
        [self hint:@"任务语音播放失败，请检查音频输出"];
      [self startNextAlert];
    });
  };
  NSError *err = nil;
  if ([t launchAndReturnError:&err]) {
    alertPlayer = t;
    [self trace:[NSString stringWithFormat:@"%@ %@ %@ volume=%@", event[3], lang,
                                           file.lastPathComponent, event[2]]];
  } else {
    [self trace:[NSString stringWithFormat:@"afplay launch error=%ld", (long)err.code]];
    if (ready)
      [self hint:@"无法打开系统播放器"];
    [self startNextAlert];
  }
}
- (void)alert:(NSString *)kind preview:(BOOL)preview {
  if (testing || ![@[ @"complete", @"approval" ] containsObject:kind])
    return;
  NSString *lang = cfg[@"voice"] ?: @"ja";
  if (![@[ @"ja", @"zh", @"en" ] containsObject:lang])
    lang = @"ja";
  double volume = MIN(1., MAX(0., [(cfg[@"taskVolume"] ?: @40) doubleValue] / 100.));
  if (!volume) {
    [self trace:@"skip volume=0"];
    if (preview)
      [self hint:@"任务音量为零"];
    return;
  }
  if (!alerts)
    alerts = [NSMutableArray new];
  if (alerts.count >= 4) {
    [self trace:@"skip queue full"];
    return;
  }
  [alerts addObject:@[ kind, lang, @(volume), preview ? @"preview" : @"automatic" ]];
  [self startNextAlert];
}
- (void)deliver:(NSArray *)events {
  for (id event in events) {
    BOOL approval = [event isEqual:@"approval"];
    if (!approval && ![event isKindOfClass:NSNumber.class])
      continue;
    BOOL foreground = [WS.frontmostApplication.bundleIdentifier isEqual:COD] || usingUI;
    NSString *skip = nil;
    if (![cfg[@"task"] boolValue] || [cfg[@"hide"] boolValue])
      skip = @"off";
    else if ([self quietNow])
      skip = @"quiet";
    else if (!approval && [event doubleValue] < [(cfg[@"threshold"] ?: @15) doubleValue])
      skip = @"threshold";
    else if (!approval && foreground && [(cfg[@"bg"] ?: @YES) boolValue])
      skip = @"background-only";
    [self trace:[NSString stringWithFormat:@"event=%@ foreground=%d result=%@", event, foreground,
                                           skip ?: @"accepted"]];
    if (!skip)
      [self alert:approval ? @"approval" : @"complete" preview:NO];
  }
}
- (void)startStatus {
  lastRestart = NSProcessInfo.processInfo.systemUptime;
  pollPending = NO;
  statusReady = NO;
  watcher = python(@"status", @[]);
  NSPipe *in = [NSPipe pipe], *out = [NSPipe pipe];
  watcher.standardInput = in;
  watcher.standardOutput = out;
  send = in.fileHandleForWriting;
  receive = out.fileHandleForReading;
  buffer = [NSMutableData data];
  __weak Leaf *weakSelf = self;
  receive.readabilityHandler = ^(NSFileHandle *h) {
    Leaf *owner = weakSelf;
    if (!owner)
      return;
    NSData *d = h.availableData;
    if (!d.length) {
      h.readabilityHandler = nil;
      return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (owner->receive != h)
        return;
      [owner->buffer appendData:d];
      if (![owner->buffer length] ||
          ((char *)owner->buffer.bytes)[owner->buffer.length - 1] != '\n')
        return;
      NSDictionary *r = [NSJSONSerialization JSONObjectWithData:owner->buffer options:0 error:nil];
      [owner->buffer setLength:0];
      owner->pollPending = NO;
      if (!r || [r[@"readError"] boolValue]) {
        if (!owner->statusFailed)
          [owner trace:@"watcher read error"];
        owner->statusFailed = YES;
        return;
      }
      if (!owner->statusReady || owner->statusFailed) {
        [owner trace:[NSString stringWithFormat:@"watcher ready task=%d files=%d",
                                                [owner->cfg[@"task"] boolValue],
                                                [r[@"watched"] intValue]]];
        owner->statusReady = YES;
        owner->statusFailed = NO;
      }
      [owner deliver:r[@"events"]];
      if ([r[@"desktop"] count] == 2) {
        owner->mode = r[@"desktop"][0];
        owner->sizes = r[@"desktop"][1];
      }
      if (owner->ready && r)
        [owner run:@"updateData" args:@[ r ]];
    });
  };
  if (![watcher launchAndReturnError:nil])
    [self trace:@"watcher launch failed"];
}
- (void)poll {
  if (!watcher.running && NSProcessInfo.processInfo.systemUptime - lastRestart > 5) {
    receive.readabilityHandler = nil;
    [send closeFile];
    [self trace:@"watcher restart"];
    [self startStatus];
  }
  if (pollPending || !watcher.running)
    return;
  pollPending = YES;
  NSMutableDictionary *a = [NSMutableDictionary new];
  for (NSString *k in @[ @"quota", @"speed", @"task", @"online" ])
    a[k] = @(!testing && [cfg[k] boolValue] &&
             (![cfg[@"hide"] boolValue] || [k isEqual:@"quota"] || [k isEqual:@"online"]));
  @try {
    [send
        writeData:[[json(a) stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding]];
  } @catch (NSException *e) {
    pollPending = NO;
  }
}
- (void)input:(BOOL)on {
  if (testing)
    return;
  usingUI = on;
  board.ignoresMouseEvents = !on;
  if (on) {
    [handle orderOut:nil];
    [board makeKeyAndOrderFront:nil];
    [board makeFirstResponder:web];
  } else {
    [board resignKeyWindow];
    if (wasFront)
      [handle orderFrontRegardless];
  }
}
- (void)go {
  NSWorkspaceOpenConfiguration *options = [NSWorkspaceOpenConfiguration configuration];
  if ([cfg[@"landing"] isEqual:@"new"] &&
      ![NSRunningApplication runningApplicationsWithBundleIdentifier:COD].count) {
    [WS openURLs:@[ [NSURL URLWithString:@"codex://threads/new"] ]
        withApplicationAtURL:[NSURL fileURLWithPath:@"/Applications/ChatGPT.app"]
               configuration:options
           completionHandler:nil];
    return;
  }
  [WS openApplicationAtURL:[NSURL fileURLWithPath:@"/Applications/ChatGPT.app"]
             configuration:options
         completionHandler:nil];
}
- (void)control:(id)sender {
  NSInteger tag = [sender tag];
  if (tag == 3) {
    [self go];
    return;
  }
  if (tag == 4) {
    [self studio];
    return;
  }
  if (tag == 7) {
    [NSApp terminate:nil];
    return;
  }
  if (tag == 5 || tag == 6) {
    BOOL restore = tag == 6;
    if (prompt(restore ? @"恢复此前的外观？" : @"应用暖白和石墨主题？",
               restore
                   ? @"还原本预览版保存的明暗配色和受管理的字号。安装后对这两组配色的手动修改会被替换。"
                   : @"将备份原配色并更新 ~/.codex/config.toml 的外观字段。",
               @[ @"取消", @"继续" ]) != 1)
      return;
    // Serialize with pending font writes. Validate the original palette before
    // changing any managed preferences or disabling appearance sync.
    __block BOOL ok = NO;
    dispatch_sync(writes, ^{
      if (restore && (!execute(@"theme", @[ @"restore", @"--test" ]) ||
                      !execute(@"prefs", @[ @"all" ])))
        return;
      ok = execute(@"theme", @[ restore ? @"restore" : @"apply" ]);
    });
    if (ok && restore) {
      NSMutableDictionary *settings = [cfg mutableCopy] ?: [NSMutableDictionary new];
      settings[@"sync"] = @NO;
      [D setObject:settings forKey:@"mac043"];
      [self js:@"p.sync=false;lastSync='';render()"];
    }
    prompt(ok ? @"外观已更新" : @"部分外观未更新",
           ok ? @"若客户端尚未刷新，请在任务结束后重开 ChatGPT。"
              : @"请检查配置与原主题备份。遇到内联配色、旧版空备份或文件冲突时，请先保留原件并查阅恢复说明。",
           @[ @"好" ]);
    return;
  }
  if (!ready)
    return;
  if (!wasFront) {
    [self go];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 700 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
      if (self->wasFront)
        [self control:sender];
    });
    return;
  }
  if (tag == 1)
    [self js:@"if(!playing)layout()"];
  else if (tag == 2)
    [self js:@"if(!dial.open){shade.hidden=true;play(true)}"];
  else
    [self js:@"menu()"];
}
- (void)studio {
  [WS openURL:[NSURL fileURLWithPath:path(@"Studio.html")]];
}
- (void)tone:(BOOL)dark {
  if (button.image && dark == wasDark)
    return;
  wasDark = dark;
  button.image = [NSImage imageWithSystemSymbolName:@"infinity" accessibilityDescription:@"叶脉设置"];
  button.imagePosition = NSImageOnly;
  button.contentTintColor = dark ? NSColor.whiteColor : NSColor.blackColor;
  button.layer.backgroundColor = [NSColor colorWithWhite:dark ? .12 : .986 alpha:.96].CGColor;
}
static OSStatus layoutKey(EventHandlerCallRef chain, EventRef event, void *ctx) {
  Leaf *obj = (__bridge Leaf *)ctx;
  [obj js:@"if(dial.open)layoutRoot.getElementById('lv-cancel').click();else if(!playing)layout()"];
  return noErr;
}
- (void)applicationDidFinishLaunching:(NSNotification *)n {
  testing = [NSProcessInfo.processInfo.arguments containsObject:@"--verify"];
#ifdef LV_TEST
  if (testing && !findPython()) {
    [NSApp terminate:nil];
    return;
  }
#else
  testing = NO;
#endif
  if (!testing && !prepare()) {
    [NSApp terminate:nil];
    return;
  }
  mode = @"system";
  sizes = @[ @15, @13 ];
  writes = dispatch_queue_create("leaf.settings", DISPATCH_QUEUE_SERIAL);
  cfg = [D dictionaryForKey:@"mac043"];
  if (!cfg) {
    NSMutableDictionary *d = [NSMutableDictionary new];
    for (NSString *k in @[
           @"quota", @"speed", @"timer", @"remind", @"interval", @"volume", @"sound", @"left", @"hide",
           @"noart", @"alpha"
         ]) {
      if ([D objectForKey:k])
        d[k] = [D objectForKey:k];
    }
    if ([D integerForKey:@"seconds"] == 14)
      d[@"mode"] = @"full";
    cfg = d;
  }
  if (testing)
    cfg = @{@"quota" : @YES, @"timer" : @YES, @"speed" : @YES, @"remind" : @YES, @"volume" : @0};
  if (!testing) {
    EventTypeSpec spec = {kEventClassKeyboard, kEventHotKeyPressed};
    InstallApplicationEventHandler(layoutKey, 1, &spec, (__bridge void *)self, NULL);
    [self startStatus];
    [self poll];
  }
  board = panel(NO);
  handle = panel(YES);
  button = [NSButton buttonWithTitle:@"∞" target:self action:@selector(control:)];
  button.bordered = NO;
  button.frame = handle.contentView.bounds;
  button.wantsLayer = YES;
  button.layer.cornerRadius = 7;
  button.toolTip = @"叶脉设置";
  [handle.contentView addSubview:button];
  [self tone:NO];
  if (!testing) {
    item = [NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
    item.button.image = [NSImage imageWithSystemSymbolName:@"leaf" accessibilityDescription:@"叶脉"];
    NSMenu *m = [NSMenu new];
    int i = 0;
    for (NSString *t in @[
           @"叶脉设置…", @"窗口布局…", @"预览开屏", @"打开 ChatGPT", @"离线工坊…", @"应用 Codex 配色…",
           @"恢复 Codex 外观…", @"退出叶脉"
         ]) {
      if (i == 3 || i == 5 || i == 7)
        [m addItem:NSMenuItem.separatorItem];
      NSMenuItem *r = [m addItemWithTitle:t action:@selector(control:) keyEquivalent:@""];
      r.target = self;
      r.tag = i++;
    }
    item.menu = m;
  }
  WKWebViewConfiguration *c = [WKWebViewConfiguration new];
  c.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
  [c.userContentController addScriptMessageHandler:self name:@"leaf"];
  c.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
  [board setFrame:NSMakeRect(0, 45, 1750, 1020) display:NO];
  web = [[WKWebView alloc] initWithFrame:board.contentView.bounds configuration:c];
  web.navigationDelegate = self;
  [web setValue:@NO forKey:@"drawsBackground"];
  web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [board.contentView addSubview:web];
  [web loadFileURL:[NSURL fileURLWithPath:path(@"index-p2.html")]
      allowingReadAccessToURL:[NSURL fileURLWithPath:dir() isDirectory:YES]];
  if (testing) {
    board.alphaValue = .01;
    [board orderFrontRegardless];
  } else {
    NSTimer *t = [NSTimer timerWithTimeInterval:.23
                                         target:self
                                       selector:@selector(tick)
                                       userInfo:nil
                                        repeats:YES];
    t.tolerance = .035;
    [NSRunLoop.mainRunLoop addTimer:t forMode:NSRunLoopCommonModes];
    if (![FM fileExistsAtPath:@"/Applications/ChatGPT.app"])
      prompt(@"未找到 ChatGPT.app", @"请将带 Codex 的 ChatGPT.app 安装到“应用程序”文件夹。", @[ @"好" ]);
    else if ([cfg[@"autoOpen"] boolValue] || ![D dictionaryForKey:@"mac043"])
      [self go];
  }
}
- (void)webView:(WKWebView *)v
    decidePolicyForNavigationAction:(WKNavigationAction *)a
                    decisionHandler:(void (^)(WKNavigationActionPolicy))done {
  done([a.request.URL.path isEqual:path(@"index-p2.html")] && a.request.URL.fileURL
           ? WKNavigationActionPolicyAllow
           : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)v didFinishNavigation:(WKNavigation *)nav {
  [self run:@"init" args:@[ cfg, mode, sizes ]];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)v {
  ready = NO;
  [self input:NO];
  [board orderOut:nil];
  [handle orderOut:nil];
  [web reload];
}
- (void)loadImage:(NSData *)data restore:(BOOL)r {
  [self run:@"custom" args:@[ [data base64EncodedStringWithOptions:0], @(r) ]];
}
- (void)pick {
  browsing = YES;
  NSOpenPanel *d = [NSOpenPanel openPanel];
  d.allowedContentTypes = @[ UTTypePNG ];
  d.allowsMultipleSelection = NO;
  [d beginSheetModalForWindow:board
            completionHandler:^(NSModalResponse result) {
              self->browsing = NO;
              if (result != NSModalResponseOK)
                return;
              if ([FM attributesOfItemAtPath:d.URL.path error:nil].fileSize > 24000000) {
                [self hint:@"请使用 24 MB 以下的 PNG"];
                return;
              }
              NSData *data = [NSData dataWithContentsOfURL:d.URL];
              NSBitmapImageRep *img = [NSBitmapImageRep imageRepWithData:data];
              if (!img || img.pixelsWide > 8192 || img.pixelsHigh > 4608 ||
                  fabs((double)img.pixelsWide / img.pixelsHigh - 16. / 9) > .02) {
                [self hint:@"请导入 16:9 工坊 PNG，最大 8192 × 4608"];
                return;
              }
              if ([data writeToFile:path(@"user.png") atomically:YES])
                [self loadImage:data restore:NO];
              else
                [self hint:@"无法保存图片"];
            }];
}
- (void)shortcut:(BOOL)remove {
  NSString *link = [NSHomeDirectory() stringByAppendingString:@"/Desktop/ChatGPT · 叶脉.app"];
  NSString *goal = NSBundle.mainBundle.bundlePath;
  BOOL mine = [[FM destinationOfSymbolicLinkAtPath:link error:nil] isEqual:goal];
  if (remove) {
    if (mine && [FM removeItemAtPath:link error:nil])
      [self hint:@"已移除桌面入口"];
    else
      [self hint:@"没有本程序创建的入口"];
    return;
  }
  if (mine || [FM createSymbolicLinkAtPath:link withDestinationPath:goal error:nil]) {
    [self js:@"set('autoOpen',true);note('桌面入口已就绪')"];
  } else
    [self hint:@"无法创建，请检查同名文件或桌面权限"];
}
- (void)pref:(NSArray *)args {
  if (testing)
    return;
  dispatch_async(writes, ^{
    NSTask *t = python(@"prefs", args);
    BOOL ok = [t launchAndReturnError:nil];
    if (ok) {
      [t waitUntilExit];
      ok = t.terminationStatus == 0;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      [self run:@"result" args:@[ @(ok), ok ? @"已写入 Codex 偏好" : @"未同步，已保留客户端选择" ]];
    });
  });
}
- (void)locationManager:(CLLocationManager *)manager
     didUpdateLocations:(NSArray<CLLocation *> *)locations {
  CLLocationCoordinate2D c = locations.lastObject.coordinate;
  [self run:@"loc"
       args:@[ @"当前位置", @(round(c.latitude * 10) / 10), @(round(c.longitude * 10) / 10) ]];
  loc = nil;
}
- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error {
  [self hint:@"定位不可用，请选择城市或填写坐标"];
  loc = nil;
}
- (void)audio:(NSArray *)v {
  if (v.count != 2)
    return;
  NSString *n = v[0];
  if (![n isKindOfClass:NSString.class] || [n containsString:@".."] || [n hasPrefix:@"/"])
    return;
  [player stop];
  NSURL *u = [NSURL fileURLWithPath:path([NSString stringWithFormat:@"audio/%@.mp3", n])];
  player = [[AVAudioPlayer alloc] initWithContentsOfURL:u error:nil];
  player.volume = testing ? 0 : MIN(1, MAX(0, [v[1] floatValue] / 100));
  if (![player play])
    [self hint:@"语音播放失败"];
  else if (testing)
    NSLog(@"Voice %.2fs", player.duration);
}
- (void)userContentController:(WKUserContentController *)ctl
      didReceiveScriptMessage:(WKScriptMessage *)m {
  if (!m.frameInfo.mainFrame || ![m.body isKindOfClass:NSDictionary.class])
    return;
  NSString *k = m.body[@"op"];
  id v = m.body[@"value"];
  if ([k isEqual:@"ready"]) {
    ready = YES;
    if ([cfg[@"custom"] boolValue]) {
      NSData *d = [NSData dataWithContentsOfFile:path(@"user.png")];
      if (d)
        [self loadImage:d restore:YES];
    }
    if (testing)
      [self verify];
    else
      [self tick];
  } else if ([k isEqual:@"input"])
    [self input:[v boolValue]];
  else if ([k isEqual:@"save"] && !testing) {
    cfg = v;
    [D setObject:cfg forKey:@"mac043"];
    lastPoll = 0;
  } else if ([k isEqual:@"tone"])
    [self tone:[v boolValue]];
  else if ([k isEqual:@"stop"])
    [player stop];
  else if ([k isEqual:@"previewAlert"])
    [self alert:v preview:YES];
  else if ([k isEqual:@"audio"])
    [self audio:v];
  else if ([k isEqual:@"mode"] && [@[ @"restore", @"dark", @"light" ] containsObject:v])
    [self pref:@[ v ]];
  else if ([k isEqual:@"font"]) {
    if ([v count] == 4)
      [self pref:@[ @"font", [v[0] stringValue], [v[1] stringValue], v[2], v[3] ]];
    else
      [self pref:@[ @"unfont" ]];
  } else if ([k isEqual:@"locate"]) {
    loc = [CLLocationManager new];
    loc.delegate = self;
    loc.desiredAccuracy = kCLLocationAccuracyThreeKilometers;
    [loc requestLocation];
  } else if ([k isEqual:@"import"])
    [self pick];
  else if ([k isEqual:@"shortcut"] || [k isEqual:@"removeShortcut"])
    [self shortcut:[k hasPrefix:@"remove"]];
  else if ([k isEqual:@"studio"])
    [self studio];
  else if ([k isEqual:@"error"])
    NSLog(@"Web error %@", v);
}
- (void)tick {
  double now = NSProcessInfo.processInfo.systemUptime;
  NSRunningApplication *front = WS.frontmostApplication;
  BOOL fore = [front.bundleIdentifier isEqual:COD];
  if (!fore && usingUI && [front.bundleIdentifier isEqual:NSBundle.mainBundle.bundleIdentifier])
    fore = YES;
  if ([front.bundleIdentifier isEqual:COD])
    codex = front;
  BOOL watching = [cfg[@"task"] boolValue] && ![cfg[@"hide"] boolValue];
  double interval = watching ? .85 : (fore ? ([cfg[@"speed"] boolValue] ? 2 : 6) : 30);
  if (now - lastPoll > interval) {
    lastPoll = now;
    [self poll];
  }
  if (!ready || browsing)
    return;
  CGRect r = CGRectZero;
  if (fore && codex && !codex.terminated) {
    for (NSDictionary *w in CFBridgingRelease(CGWindowListCopyWindowInfo(
             kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, 0))) {
      if ([w[@"kCGWindowOwnerPID"] intValue] != codex.processIdentifier ||
          [w[@"kCGWindowLayer"] intValue] != 0)
        continue;
      CGRect b;
      if (CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)w[@"kCGWindowBounds"], &b) &&
          b.size.width > 460 && b.size.height > 370) {
        r = b;
        break;
      }
    }
  }
  if (CGRectIsEmpty(r)) {
    if (wasFront) {
      if (hot) {
        UnregisterEventHotKey(hot);
        hot = NULL;
      }
      wasFront = NO;
      [self js:@"suspend()"];
      [self input:NO];
      [board orderOut:nil];
      [handle orderOut:nil];
    }
    return;
  }
  CGFloat x = r.origin.x, y = NSScreen.screens.firstObject.frame.size.height - CGRectGetMaxY(r),
          w = r.size.width, h = r.size.height;
  NSRect frame = NSMakeRect(x, y, w, h);
  if (!NSEqualRects(frame, board.frame))
    [board setFrame:frame display:NO];
  if (!board.visible)
    [board orderFrontRegardless];
  [handle setFrameOrigin:NSMakePoint(x + ([cfg[@"left"] boolValue] ? 15 : w - 62), y + 46)];
  if (!usingUI && !handle.visible)
    [handle orderFrontRegardless];
  if (!wasFront && !hot) {
    EventHotKeyID eid = {0x4c564d43, 1};
    RegisterEventHotKey(kVK_ANSI_L, controlKey | optionKey, eid, GetApplicationEventTarget(), 0, &hot);
  }
  wasFront = YES;
  NSPoint pt = NSEvent.mouseLocation;
  double idle = CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateCombinedSessionState,
                                                       kCGAnyInputEventType);
  [self run:@"tick" args:@[ @YES, @(isfinite(idle) ? idle : 0), @(pt.x - x), @(y + h - pt.y), mode ]];
  if (opened != codex.processIdentifier) {
    opened = codex.processIdentifier;
    [self js:@"play(false)"];
  }
}
- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)has {
  [self go];
  return NO;
}
- (void)applicationWillTerminate:(NSNotification *)n {
  if (hot)
    UnregisterEventHotKey(hot);
  [player stop];
  if (alertPlayer.running)
    [alertPlayer terminate];
  receive.readabilityHandler = nil;
  [send closeFile];
  if (watcher.running)
    [watcher terminate];
}
#ifdef LV_TEST
#include "verify.h"
#else
- (void)verify {
}
#endif
@end
int main(int argc, char **argv) {
  @autoreleasepool {
    NSApplication *app = NSApplication.sharedApplication;
    [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
    static Leaf *l;
    l = [Leaf new];
    app.delegate = l;
    [app run];
  }
  return 0;
}
