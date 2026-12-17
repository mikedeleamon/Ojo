import UIKit

/// Makes the tab bar a little smaller while a page scrolls down and puts it back
/// on the way up, keeping every button, the way Instagram does.
///
/// iOS only offers collapsing the bar to a single button
/// (`tabBarMinimizeBehavior`), so this scales what the bar draws instead. It
/// watches drags on the window, so every tab is covered without per-screen code.
@available(iOS 26.0, *)
final class TabBarShrinker: NSObject, UIGestureRecognizerDelegate {
  static let shared = TabBarShrinker()

  private static let shrunkScale: CGFloat = 0.86
  private static let duration: TimeInterval = 0.25
  /// Points a finger moves before the bar reacts.
  private static let travel: CGFloat = 12

  private weak var tabs: UITabBarController?
  private var isShrunk = false
  private var shrunkIndex = 0
  /// The tab controller of the page being dragged, if it's one that scrolls.
  private weak var dragging: UITabBarController?

  func watch(_ window: UIWindow) {
    if window.gestureRecognizers?.contains(where: { $0.delegate === self }) == true { return }
    let pan = UIPanGestureRecognizer(target: self, action: #selector(panned(_:)))
    pan.cancelsTouchesInView = false
    pan.delaysTouchesEnded = false
    pan.delegate = self
    window.addGestureRecognizer(pan)
  }

  // Never compete with the page's own scrolling, buttons or swipes.
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool {
    true
  }

  // Touching the bar, or having moved to another tab, brings it back to full size.
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    if isShrunk, let tabs, let view = touch.view,
      view.isDescendant(of: tabs.tabBar) || tabs.selectedIndex != shrunkIndex {
      setShrunk(false, in: tabs)
    }
    return true
  }

  @objc private func panned(_ pan: UIPanGestureRecognizer) {
    guard let window = pan.view as? UIWindow else { return }
    switch pan.state {
    case .began:
      dragging = tabsForPage(at: pan.location(in: window), in: window)
    case .changed:
      let move = pan.translation(in: window)
      guard let dragging, abs(move.y) > Self.travel, abs(move.y) > abs(move.x) else { return }
      setShrunk(move.y < 0, in: dragging)
      // Measure from here, so reversing mid-drag is picked up too.
      pan.setTranslation(.zero, in: window)
    default:
      dragging = nil
    }
  }

  /// Nil unless the point is on a tab's page that scrolls up and down, on a
  /// regular iPhone. Sheets and modals don't count.
  private func tabsForPage(at point: CGPoint, in window: UIWindow) -> UITabBarController? {
    // A foldable has its bar in a side column or a window wider than any phone
    // (same rule as src/lib/layout/sideRail.ts).
    guard UIDevice.current.userInterfaceIdiom == .phone,
      window.safeAreaInsets.right == 0, window.bounds.width < 600
    else { return nil }

    var view = window.hitTest(point, with: nil)
    while let current = view {
      if let scroll = current as? UIScrollView, scrollsVertically(scroll) {
        var responder: UIResponder? = scroll
        while let next = responder, !(next is UIViewController) { responder = next.next }
        return (responder as? UIViewController)?.tabBarController
      }
      view = current.superview
    }
    return nil
  }

  private func scrollsVertically(_ scroll: UIScrollView) -> Bool {
    let inset = scroll.adjustedContentInset
    return scroll.isScrollEnabled
      && scroll.contentSize.height > scroll.bounds.height - inset.top - inset.bottom + 1
  }

  private func setShrunk(_ shrunk: Bool, in controller: UITabBarController) {
    guard shrunk != isShrunk || controller !== tabs else { return }
    tabs = controller
    isShrunk = shrunk
    shrunkIndex = controller.selectedIndex

    // The layer's sublayers, not the view: UIKit resizes a transformed tab bar,
    // which cancels the scale out.
    let layer = controller.tabBar.layer
    let target = shrunk
      ? CATransform3DMakeScale(Self.shrunkScale, Self.shrunkScale, 1)
      : CATransform3DIdentity
    if !UIAccessibility.isReduceMotionEnabled {
      let animation = CABasicAnimation(keyPath: "sublayerTransform")
      animation.fromValue = NSValue(
        caTransform3D: layer.presentation()?.sublayerTransform ?? layer.sublayerTransform)
      animation.toValue = NSValue(caTransform3D: target)
      animation.duration = Self.duration
      animation.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
      layer.add(animation, forKey: "ojoShrink")
    }
    layer.sublayerTransform = target
  }
}
