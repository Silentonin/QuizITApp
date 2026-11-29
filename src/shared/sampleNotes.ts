export interface SampleLectureNote {
  id: string;
  title: string;
  discipline: string;
  content: string;
}

export const SAMPLE_LECTURE_NOTES: SampleLectureNote[] = [
  {
    id: 'calculus-ibp',
    title: 'Integration by Parts & Taylor Remainder',
    discipline: 'Calculus II',
    content: `Lecture 07: Integration by Parts & Taylor Polynomials

1. Integration by Parts Formula
Derived from the product rule for differentiation: d/dx [u(x)v(x)] = u'(x)v(x) + u(x)v'(x).
Integrating both sides yields:
∫ u dv = u·v - ∫ v du

Choosing u via the LIATE heuristic (Logarithmic, Inverse trigonometric, Algebraic, Trigonometric, Exponential):
Pick u as the function appearing earliest in LIATE, and dv as the remaining factor.

Worked Example 1: Evaluate ∫ x·e^(2x) dx
Let u = x (Algebraic), so du = dx.
Let dv = e^(2x) dx (Exponential), so v = (1/2)e^(2x).
Applying ∫ u dv = u·v - ∫ v du:
∫ x·e^(2x) dx = (x/2)e^(2x) - ∫ (1/2)e^(2x) dx = (x/2)e^(2x) - (1/4)e^(2x) + C.

2. Second-Degree Taylor Polynomial
For a function f differentiable n times at x = a, the nth-degree Taylor polynomial is:
T_n(x) = Σ_{k=0}^{n} [ f^(k)(a) / k! ] · (x - a)^k

For f(x) = ln(x) centered at a = 1:
- f(1) = ln(1) = 0
- f'(x) = 1/x => f'(1) = 1
- f''(x) = -1/x^2 => f''(1) = -1
- f'''(x) = 2/x^3 => f'''(1) = 2
Thus T_2(x) = 0 + 1(x - 1) - (1/2!)(x - 1)^2 = (x - 1) - (1/2)(x - 1)^2.

Lagrange Remainder Bound:
|R_n(x)| <= [ M / (n + 1)! ] · |x - a|^(n + 1), where M >= |f^(n+1)(c)| for all c between a and x.`,
  },
  {
    id: 'thermo-carnot',
    title: 'Carnot Heat Engines & Entropy',
    discipline: 'Thermodynamics',
    content: `Lecture 11: Second Law of Thermodynamics, Carnot Cycle & Entropy

1. Kelvin-Planck Statement & Thermal Efficiency
No heat engine operating in a cyclic process can convert 100% of absorbed heat into mechanical work.
For any heat engine absorbing heat Q_H from a hot reservoir at temperature T_H and rejecting heat Q_C to a cold reservoir at T_C:
Net work output: W_net = Q_H - Q_C
Thermal efficiency: η = W_net / Q_H = 1 - (Q_C / Q_H)

2. Carnot Efficiency Limit
A Carnot engine operates on a fully reversible cycle (two isothermal processes and two adiabatic processes).
Because the cycle is reversible, Q_C / Q_H = T_C / T_H where temperatures MUST be in Kelvin (K = °C + 273.15).
Maximum theoretical efficiency:
η_Carnot = 1 - (T_C / T_H)

Worked Example:
A steam power plant operates between T_H = 600 K and T_C = 300 K.
η_Carnot = 1 - (300 / 600) = 0.50 (or 50%).
If it absorbs Q_H = 800 kJ per cycle, the maximum possible work is W_max = 0.50 × 800 kJ = 400 kJ.

3. Clausius Inequality & Entropy (S)
Entropy is a state function defined for a reversible process by:
ΔS = ∫ (δQ_rev / T)
For any isolated system (system + surroundings), the total entropy change satisfies:
ΔS_total = ΔS_system + ΔS_surroundings >= 0
Equality holds only for ideal reversible processes; for all real irreversible processes, ΔS_total > 0.`,
  },
  {
    id: 'linalg-eigen',
    title: 'Eigenvalues, Eigenvectors & Trace',
    discipline: 'Linear Algebra',
    content: `Lecture 09: Eigenvalues, Characteristic Polynomial & Diagonalization

1. Core Definition
Let A be an n × n square matrix. A nonzero vector v in R^n is an eigenvector of A if:
A·v = λ·v
for some scalar λ, called the eigenvalue corresponding to v. Note: The zero vector 0 is never considered an eigenvector, though λ = 0 can be an eigenvalue (which occurs if and only if A is singular / det(A) = 0).

2. Characteristic Equation
Rearranging A·v = λ·I·v gives (A - λI)v = 0.
A nonzero vector v exists if and only if the matrix (A - λI) is singular:
det(A - λI) = 0

3. Trace and Determinant Identities
For any 2 × 2 matrix A = [[a, b], [c, d]]:
- Characteristic polynomial: λ^2 - tr(A)·λ + det(A) = 0
- Trace: tr(A) = a + d = λ_1 + λ_2
- Determinant: det(A) = ad - bc = λ_1 · λ_2

Worked Example:
Let A = [[4, 1], [2, 3]].
tr(A) = 4 + 3 = 7, and det(A) = (4)(3) - (1)(2) = 10.
Characteristic equation: λ^2 - 7λ + 10 = 0 => (λ - 5)(λ - 2) = 0.
Eigenvalues are λ_1 = 5 and λ_2 = 2.
Notice λ_1 + λ_2 = 7 = tr(A) and λ_1 · λ_2 = 10 = det(A).

4. Diagonalization Criterion
An n × n matrix A is diagonalizable (A = P D P^-1) if and only if A has n linearly independent eigenvectors. In particular, if all n eigenvalues of A are distinct, then A is guaranteed to be diagonalizable.`,
  },
];
