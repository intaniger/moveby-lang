Feature: Limits — a legal program of a large shape still runs

  @LIM-01
  Scenario: a long chain of functions
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + 1
      let f2 = f1 + 1
      let f3 = f2 + 1
      let f4 = f3 + 1
      let f5 = f4 + 1
      let f6 = f5 + 1
      let f7 = f6 + 1
      let f8 = f7 + 1
      let f9 = f8 + 1
      let f10 = f9 + 1
      let f11 = f10 + 1
      let f12 = f11 + 1
      let f13 = f12 + 1
      let f14 = f13 + 1
      let f15 = f14 + 1
      let f16 = f15 + 1
      let f17 = f16 + 1
      let f18 = f17 + 1
      let f19 = f18 + 1
      let f20 = f19 + 1
      out field y = f20
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 21

  @LIM-02
  Scenario: a read fan-out of sixteen levels
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + f0
      let f2 = f1 + f1
      let f3 = f2 + f2
      let f4 = f3 + f3
      let f5 = f4 + f4
      let f6 = f5 + f5
      let f7 = f6 + f6
      let f8 = f7 + f7
      let f9 = f8 + f8
      let f10 = f9 + f9
      let f11 = f10 + f10
      let f12 = f11 + f11
      let f13 = f12 + f12
      let f14 = f13 + f13
      let f15 = f14 + f14
      let f16 = f15 + f15
      out field y = f16
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 65536

  # A zero-argument call is computed once per frame, so the work of this program grows with
  # its size, not with its readers, and the step ceiling does not fire. §10 commitment 8
  # demands that for every legal program. A fan-out through a call with arguments: LIM-06.
  @LIM-03
  Scenario: a read fan-out of twenty levels
    Given the program:
      """
      let f0 = 1
      let f1 = f0 + f0
      let f2 = f1 + f1
      let f3 = f2 + f2
      let f4 = f3 + f3
      let f5 = f4 + f4
      let f6 = f5 + f5
      let f7 = f6 + f6
      let f8 = f7 + f7
      let f9 = f8 + f8
      let f10 = f9 + f9
      let f11 = f10 + f10
      let f12 = f11 + f11
      let f13 = f12 + f12
      let f14 = f13 + f13
      let f15 = f14 + f14
      let f16 = f15 + f15
      let f17 = f16 + f16
      let f18 = f17 + f17
      let f19 = f18 + f18
      let f20 = f19 + f19
      out field y = f20
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 1048576

  # The depth that overflows depends on the stack that is left. A cold process overflows near
  # 45 parentheses, so a scenario that must pass stays far under that.
  @LIM-04
  Scenario: parentheses twenty deep
    Given the program:
      """
      out field y = ((((((((((((((((((((7))))))))))))))))))))
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7

  # The grammar sets no depth limit, so this program is legal. One thread's stack is not:
  # the parser descends per `(`. The compiler re-runs a parse this deep on a thread whose
  # stack is sized for it, so it never throws on legal input.
  @LIM-05
  Scenario: parentheses two hundred deep
    Given the program:
      """
      out field y = ((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((7))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is 7

  # Every leaf of this program is legal for the verifier in `runtime/`: ten frames deep, of 16,
  # and a stack of four. Measured 2026-11-30 in a scratch copy of `runtime/`: it verifies and
  # gives 4^9 = 262144. §10 commitment 8: every error is a compile-time or verify-time error, so
  # `draw` must give the value.
  @LIM-06 @bug @D15
  Scenario: a call fan-out through a function with an argument
    Fails with: step limit exceeded
    Given the program:
      """
      state { s }
      let f0 a = a
      let f1 a = f0(a) + f0(a) + f0(a) + f0(a)
      let f2 a = f1(a) + f1(a) + f1(a) + f1(a)
      let f3 a = f2(a) + f2(a) + f2(a) + f2(a)
      let f4 a = f3(a) + f3(a) + f3(a) + f3(a)
      let f5 a = f4(a) + f4(a) + f4(a) + f4(a)
      let f6 a = f5(a) + f5(a) + f5(a) + f5(a)
      let f7 a = f6(a) + f6(a) + f6(a) + f6(a)
      let f8 a = f7(a) + f7(a) + f7(a) + f7(a)
      let f9 a = f8(a) + f8(a) + f8(a) + f8(a)
      out field y = f9(s)
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 1 |
    Then in frame "f", y is 262144

  # METHODOLOGY §3.5, depth: each right-nested form, 200 deep. Measured 2026-11-30 in a cold
  # process, one run per point: 32-46 ms at depth 200, 270-610 ms at 1000, up to 1.5 s at 3000
  # (`let … in`). The step past 200 includes the deep-stack path. Nested calls: GAP-03.
  @LIM-07
  Scenario Outline: a right-nested form two hundred deep
    Given the program:
      """
      state { s }
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 0 |
    Then in frame "f", y is <value>
    Given the program:
      """
      out field after = 1
      """
    When the program is compiled
    And the program is initialised
    And frame "after" is drawn
    Then in frame "after", after is 1

    Examples:
      | form       | expression | value |
      | if chain   | if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else if s then 1 else 7 | 7 |
      | let chain  | let a0 = 0 in let a1 = 1 in let a2 = 2 in let a3 = 3 in let a4 = 4 in let a5 = 5 in let a6 = 6 in let a7 = 7 in let a8 = 8 in let a9 = 9 in let a10 = 10 in let a11 = 11 in let a12 = 12 in let a13 = 13 in let a14 = 14 in let a15 = 15 in let a16 = 16 in let a17 = 17 in let a18 = 18 in let a19 = 19 in let a20 = 20 in let a21 = 21 in let a22 = 22 in let a23 = 23 in let a24 = 24 in let a25 = 25 in let a26 = 26 in let a27 = 27 in let a28 = 28 in let a29 = 29 in let a30 = 30 in let a31 = 31 in let a32 = 32 in let a33 = 33 in let a34 = 34 in let a35 = 35 in let a36 = 36 in let a37 = 37 in let a38 = 38 in let a39 = 39 in let a40 = 40 in let a41 = 41 in let a42 = 42 in let a43 = 43 in let a44 = 44 in let a45 = 45 in let a46 = 46 in let a47 = 47 in let a48 = 48 in let a49 = 49 in let a50 = 50 in let a51 = 51 in let a52 = 52 in let a53 = 53 in let a54 = 54 in let a55 = 55 in let a56 = 56 in let a57 = 57 in let a58 = 58 in let a59 = 59 in let a60 = 60 in let a61 = 61 in let a62 = 62 in let a63 = 63 in let a64 = 64 in let a65 = 65 in let a66 = 66 in let a67 = 67 in let a68 = 68 in let a69 = 69 in let a70 = 70 in let a71 = 71 in let a72 = 72 in let a73 = 73 in let a74 = 74 in let a75 = 75 in let a76 = 76 in let a77 = 77 in let a78 = 78 in let a79 = 79 in let a80 = 80 in let a81 = 81 in let a82 = 82 in let a83 = 83 in let a84 = 84 in let a85 = 85 in let a86 = 86 in let a87 = 87 in let a88 = 88 in let a89 = 89 in let a90 = 90 in let a91 = 91 in let a92 = 92 in let a93 = 93 in let a94 = 94 in let a95 = 95 in let a96 = 96 in let a97 = 97 in let a98 = 98 in let a99 = 99 in let a100 = 100 in let a101 = 101 in let a102 = 102 in let a103 = 103 in let a104 = 104 in let a105 = 105 in let a106 = 106 in let a107 = 107 in let a108 = 108 in let a109 = 109 in let a110 = 110 in let a111 = 111 in let a112 = 112 in let a113 = 113 in let a114 = 114 in let a115 = 115 in let a116 = 116 in let a117 = 117 in let a118 = 118 in let a119 = 119 in let a120 = 120 in let a121 = 121 in let a122 = 122 in let a123 = 123 in let a124 = 124 in let a125 = 125 in let a126 = 126 in let a127 = 127 in let a128 = 128 in let a129 = 129 in let a130 = 130 in let a131 = 131 in let a132 = 132 in let a133 = 133 in let a134 = 134 in let a135 = 135 in let a136 = 136 in let a137 = 137 in let a138 = 138 in let a139 = 139 in let a140 = 140 in let a141 = 141 in let a142 = 142 in let a143 = 143 in let a144 = 144 in let a145 = 145 in let a146 = 146 in let a147 = 147 in let a148 = 148 in let a149 = 149 in let a150 = 150 in let a151 = 151 in let a152 = 152 in let a153 = 153 in let a154 = 154 in let a155 = 155 in let a156 = 156 in let a157 = 157 in let a158 = 158 in let a159 = 159 in let a160 = 160 in let a161 = 161 in let a162 = 162 in let a163 = 163 in let a164 = 164 in let a165 = 165 in let a166 = 166 in let a167 = 167 in let a168 = 168 in let a169 = 169 in let a170 = 170 in let a171 = 171 in let a172 = 172 in let a173 = 173 in let a174 = 174 in let a175 = 175 in let a176 = 176 in let a177 = 177 in let a178 = 178 in let a179 = 179 in let a180 = 180 in let a181 = 181 in let a182 = 182 in let a183 = 183 in let a184 = 184 in let a185 = 185 in let a186 = 186 in let a187 = 187 in let a188 = 188 in let a189 = 189 in let a190 = 190 in let a191 = 191 in let a192 = 192 in let a193 = 193 in let a194 = 194 in let a195 = 195 in let a196 = 196 in let a197 = 197 in let a198 = 198 in let a199 = 199 in a199 + a1 | 200 |
      | unary minus | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------7 | -7 |
      | power      | 2 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 ^ 1 | 2 |

  @LIM-07
  Scenario: a WHEN condition two hundred parentheses deep
    Given the program:
      """
      state { s }
      out field y = 1
      WHEN ((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((((s == 0)))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))))) { y = 2 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 0 |
    Then in frame "f", y is 2

  # METHODOLOGY §3.5, width. Measured 2026-11-30 in a cold process, one point each: 2000 terms
  # in 95 ms (a sum) and 69 ms (a product); 1000 fields, 1000 properties or 1000 WHEN blocks on
  # one target in about 0.1 s.
  @LIM-08
  Scenario Outline: two thousand terms in one expression
    Given the program:
      """
      out field y = <expression>
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn
    Then in frame "f", y is <value>

    Examples:
      | form    | expression | value |
      | sum     | 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 | 2000 |
      | product | 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2 | 2 |

  @LIM-08
  Scenario: a hundred fields, a hundred properties and a hundred WHEN blocks on one target
    Given the program:
      """
      state { s }
      out field f0 = 0
      out field f1 = 1
      out field f2 = 2
      out field f3 = 3
      out field f4 = 4
      out field f5 = 5
      out field f6 = 6
      out field f7 = 7
      out field f8 = 8
      out field f9 = 9
      out field f10 = 10
      out field f11 = 11
      out field f12 = 12
      out field f13 = 13
      out field f14 = 14
      out field f15 = 15
      out field f16 = 16
      out field f17 = 17
      out field f18 = 18
      out field f19 = 19
      out field f20 = 20
      out field f21 = 21
      out field f22 = 22
      out field f23 = 23
      out field f24 = 24
      out field f25 = 25
      out field f26 = 26
      out field f27 = 27
      out field f28 = 28
      out field f29 = 29
      out field f30 = 30
      out field f31 = 31
      out field f32 = 32
      out field f33 = 33
      out field f34 = 34
      out field f35 = 35
      out field f36 = 36
      out field f37 = 37
      out field f38 = 38
      out field f39 = 39
      out field f40 = 40
      out field f41 = 41
      out field f42 = 42
      out field f43 = 43
      out field f44 = 44
      out field f45 = 45
      out field f46 = 46
      out field f47 = 47
      out field f48 = 48
      out field f49 = 49
      out field f50 = 50
      out field f51 = 51
      out field f52 = 52
      out field f53 = 53
      out field f54 = 54
      out field f55 = 55
      out field f56 = 56
      out field f57 = 57
      out field f58 = 58
      out field f59 = 59
      out field f60 = 60
      out field f61 = 61
      out field f62 = 62
      out field f63 = 63
      out field f64 = 64
      out field f65 = 65
      out field f66 = 66
      out field f67 = 67
      out field f68 = 68
      out field f69 = 69
      out field f70 = 70
      out field f71 = 71
      out field f72 = 72
      out field f73 = 73
      out field f74 = 74
      out field f75 = 75
      out field f76 = 76
      out field f77 = 77
      out field f78 = 78
      out field f79 = 79
      out field f80 = 80
      out field f81 = 81
      out field f82 = 82
      out field f83 = 83
      out field f84 = 84
      out field f85 = 85
      out field f86 = 86
      out field f87 = 87
      out field f88 = 88
      out field f89 = 89
      out field f90 = 90
      out field f91 = 91
      out field f92 = 92
      out field f93 = 93
      out field f94 = 94
      out field f95 = 95
      out field f96 = 96
      out field f97 = 97
      out field f98 = 98
      out field f99 = 99
      object o = text("o") { p0 = 0, p1 = 1, p2 = 2, p3 = 3, p4 = 4, p5 = 5, p6 = 6, p7 = 7, p8 = 8, p9 = 9, p10 = 10, p11 = 11, p12 = 12, p13 = 13, p14 = 14, p15 = 15, p16 = 16, p17 = 17, p18 = 18, p19 = 19, p20 = 20, p21 = 21, p22 = 22, p23 = 23, p24 = 24, p25 = 25, p26 = 26, p27 = 27, p28 = 28, p29 = 29, p30 = 30, p31 = 31, p32 = 32, p33 = 33, p34 = 34, p35 = 35, p36 = 36, p37 = 37, p38 = 38, p39 = 39, p40 = 40, p41 = 41, p42 = 42, p43 = 43, p44 = 44, p45 = 45, p46 = 46, p47 = 47, p48 = 48, p49 = 49, p50 = 50, p51 = 51, p52 = 52, p53 = 53, p54 = 54, p55 = 55, p56 = 56, p57 = 57, p58 = 58, p59 = 59, p60 = 60, p61 = 61, p62 = 62, p63 = 63, p64 = 64, p65 = 65, p66 = 66, p67 = 67, p68 = 68, p69 = 69, p70 = 70, p71 = 71, p72 = 72, p73 = 73, p74 = 74, p75 = 75, p76 = 76, p77 = 77, p78 = 78, p79 = 79, p80 = 80, p81 = 81, p82 = 82, p83 = 83, p84 = 84, p85 = 85, p86 = 86, p87 = 87, p88 = 88, p89 = 89, p90 = 90, p91 = 91, p92 = 92, p93 = 93, p94 = 94, p95 = 95, p96 = 96, p97 = 97, p98 = 98, p99 = 99 }
      out field y = 0
      WHEN s > 0 { y = 1 }
      WHEN s > 1 { y = 2 }
      WHEN s > 2 { y = 3 }
      WHEN s > 3 { y = 4 }
      WHEN s > 4 { y = 5 }
      WHEN s > 5 { y = 6 }
      WHEN s > 6 { y = 7 }
      WHEN s > 7 { y = 8 }
      WHEN s > 8 { y = 9 }
      WHEN s > 9 { y = 10 }
      WHEN s > 10 { y = 11 }
      WHEN s > 11 { y = 12 }
      WHEN s > 12 { y = 13 }
      WHEN s > 13 { y = 14 }
      WHEN s > 14 { y = 15 }
      WHEN s > 15 { y = 16 }
      WHEN s > 16 { y = 17 }
      WHEN s > 17 { y = 18 }
      WHEN s > 18 { y = 19 }
      WHEN s > 19 { y = 20 }
      WHEN s > 20 { y = 21 }
      WHEN s > 21 { y = 22 }
      WHEN s > 22 { y = 23 }
      WHEN s > 23 { y = 24 }
      WHEN s > 24 { y = 25 }
      WHEN s > 25 { y = 26 }
      WHEN s > 26 { y = 27 }
      WHEN s > 27 { y = 28 }
      WHEN s > 28 { y = 29 }
      WHEN s > 29 { y = 30 }
      WHEN s > 30 { y = 31 }
      WHEN s > 31 { y = 32 }
      WHEN s > 32 { y = 33 }
      WHEN s > 33 { y = 34 }
      WHEN s > 34 { y = 35 }
      WHEN s > 35 { y = 36 }
      WHEN s > 36 { y = 37 }
      WHEN s > 37 { y = 38 }
      WHEN s > 38 { y = 39 }
      WHEN s > 39 { y = 40 }
      WHEN s > 40 { y = 41 }
      WHEN s > 41 { y = 42 }
      WHEN s > 42 { y = 43 }
      WHEN s > 43 { y = 44 }
      WHEN s > 44 { y = 45 }
      WHEN s > 45 { y = 46 }
      WHEN s > 46 { y = 47 }
      WHEN s > 47 { y = 48 }
      WHEN s > 48 { y = 49 }
      WHEN s > 49 { y = 50 }
      WHEN s > 50 { y = 51 }
      WHEN s > 51 { y = 52 }
      WHEN s > 52 { y = 53 }
      WHEN s > 53 { y = 54 }
      WHEN s > 54 { y = 55 }
      WHEN s > 55 { y = 56 }
      WHEN s > 56 { y = 57 }
      WHEN s > 57 { y = 58 }
      WHEN s > 58 { y = 59 }
      WHEN s > 59 { y = 60 }
      WHEN s > 60 { y = 61 }
      WHEN s > 61 { y = 62 }
      WHEN s > 62 { y = 63 }
      WHEN s > 63 { y = 64 }
      WHEN s > 64 { y = 65 }
      WHEN s > 65 { y = 66 }
      WHEN s > 66 { y = 67 }
      WHEN s > 67 { y = 68 }
      WHEN s > 68 { y = 69 }
      WHEN s > 69 { y = 70 }
      WHEN s > 70 { y = 71 }
      WHEN s > 71 { y = 72 }
      WHEN s > 72 { y = 73 }
      WHEN s > 73 { y = 74 }
      WHEN s > 74 { y = 75 }
      WHEN s > 75 { y = 76 }
      WHEN s > 76 { y = 77 }
      WHEN s > 77 { y = 78 }
      WHEN s > 78 { y = 79 }
      WHEN s > 79 { y = 80 }
      WHEN s > 80 { y = 81 }
      WHEN s > 81 { y = 82 }
      WHEN s > 82 { y = 83 }
      WHEN s > 83 { y = 84 }
      WHEN s > 84 { y = 85 }
      WHEN s > 85 { y = 86 }
      WHEN s > 86 { y = 87 }
      WHEN s > 87 { y = 88 }
      WHEN s > 88 { y = 89 }
      WHEN s > 89 { y = 90 }
      WHEN s > 90 { y = 91 }
      WHEN s > 91 { y = 92 }
      WHEN s > 92 { y = 93 }
      WHEN s > 93 { y = 94 }
      WHEN s > 94 { y = 95 }
      WHEN s > 95 { y = 96 }
      WHEN s > 96 { y = 97 }
      WHEN s > 97 { y = 98 }
      WHEN s > 98 { y = 99 }
      WHEN s > 99 { y = 100 }
      """
    When the program is compiled
    And the program is initialised
    And frame "f" is drawn with state:
      | s | 50 |
    Then in frame "f", f0 is 0
    And in frame "f", f99 is 99
    And in frame "f", o.p0 is 0
    And in frame "f", o.p99 is 99
    And in frame "f", y is 50
