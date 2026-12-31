# Blender's python (needs numpy): python3.13 tests/close-seams.test.py
import os, sys, unittest, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts", "fitlab"))
from close_seams import close_seams

def two_sheets(gap):
    N = 12; P, F = [], []
    for s in (0, 1):
        o = len(P)
        P += [((x * .01 + gap / 2) * (1 if s else -1), y * .01, 0) for y in range(N) for x in range(N)]
        F += [t for y in range(N - 1) for x in range(N - 1) for a in [o + y * N + x] for t in ((a, a + 1, a + N), (a + 1, a + N + 1, a + N))]
    return np.array(P), np.array(F), np.array([(y * N, N * N + y * N) for y in range(N)])

class T(unittest.TestCase):
    def test_closes_and_keeps_far_cloth(self):
        P, F, S = two_sheets(.01); Q, closed, left = close_seams(P, F, S)
        self.assertEqual((closed, left), (12, 0))
        self.assertLess(np.abs(Q[S[:, 0]] - Q[S[:, 1]]).max(), 1e-6)
        far = np.abs(P[:, 0]) > .075; self.assertLess(np.abs(Q[far] - P[far]).max(), 1e-7)
        self.assertGreater(np.diff(Q[144:156, 0]).min(), 0)          # points keep their order: no fold at the seam
    def test_closed_seam_is_untouched(self):
        P, F, S = two_sheets(0.); Q, closed, _ = close_seams(P, F, S)
        self.assertEqual(closed, 0); self.assertLess(np.abs(Q - P).max(), 1e-7)
    def test_wide_gap_is_left(self):
        P, F, S = two_sheets(.05); Q, _, left = close_seams(P, F, S)
        self.assertEqual(left, 12); self.assertLess(np.abs(Q - P).max(), 1e-7)
unittest.main()
