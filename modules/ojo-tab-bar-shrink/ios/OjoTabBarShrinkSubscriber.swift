import ExpoModulesCore
import UIKit

/// Starts TabBarShrinker at launch. Nothing in JavaScript calls into this.
public class OjoTabBarShrinkSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    guard #available(iOS 26.0, *) else { return true }
    NotificationCenter.default.addObserver(
      forName: UIWindow.didBecomeKeyNotification, object: nil, queue: .main
    ) { note in
      if let window = note.object as? UIWindow { TabBarShrinker.shared.watch(window) }
    }
    return true
  }
}
