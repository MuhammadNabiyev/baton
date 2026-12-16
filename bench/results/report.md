# Baton benchmark

60 runs, generated 2026-12-16T23:15:30.453Z. Cells show median (mean).

## Baseline vs Meko

| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | 30 | 0% | 19,957 (20,352) | 2,818 (2,789) | 365,721 (379,962) | 0.133 (0.134) | 13 (13.9) | 5.5 (5.8) | 46 (51)s |
| meko | 30 | 90% | 21,343 (21,458) | 2,474 (2,597) | 311,048 (309,168) | 0.132 (0.13) | 7 (8.9) | 3 (2.7) | 39 (39)s |

Saving with Meko, by median (positive means fewer):

- uncached tokens -6.9%, output tokens 12.2%, total tokens 14.9%
- cost 0.8%, turns 46.2%, shell commands 45.5%, wall time 15.5%
- pass rate +90 points

## By agent

| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| claude baseline | 30 | 0% | 19,957 (20,352) | 2,818 (2,789) | 365,721 (379,962) | 0.133 (0.134) | 13 (13.9) | 5.5 (5.8) | 46 (51)s |
| claude meko | 30 | 90% | 21,343 (21,458) | 2,474 (2,597) | 311,048 (309,168) | 0.132 (0.13) | 7 (8.9) | 3 (2.7) | 39 (39)s |

## By task

| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 baseline | 10 | 0% | 20,692 (22,145) | 2,439 (2,747) | 321,918 (362,233) | 0.128 (0.139) | 11 (12.9) | 4.5 (5.2) | 34 (45)s |
| T1 meko | 10 | 90% | 22,914 (22,958) | 2,378 (2,372) | 294,838 (314,424) | 0.133 (0.135) | 7 (7.3) | 3 (3.3) | 39 (39)s |
| T2 baseline | 10 | 0% | 18,062 (18,768) | 2,741 (2,724) | 366,497 (359,858) | 0.127 (0.126) | 12 (12.9) | 6 (6.1) | 49 (56)s |
| T2 meko | 10 | 90% | 21,382 (21,647) | 2,773 (2,912) | 312,425 (314,955) | 0.133 (0.134) | 7 (9.4) | 3 (2.7) | 41 (42)s |
| T3 baseline | 10 | 0% | 20,088 (20,144) | 3,048 (2,895) | 385,791 (417,794) | 0.139 (0.138) | 17.5 (15.9) | 5.5 (6) | 46 (52)s |
| T3 meko | 10 | 90% | 20,165 (19,769) | 2,602 (2,507) | 321,979 (298,126) | 0.124 (0.122) | 10.5 (10.1) | 2 (2.1) | 37 (36)s |

## Recall and review

| | Runs | Memories recalled | Runs with a hit | Recall tokens | Meko tokens saved | Failed checks per run |
|---|---:|---:|---:|---:|---:|---:|
| baseline | 30 | - | - | - | - | 2 (1.9) |
| meko | 30 | 8 (7.5) | 97% | 835 (798) | 8,400 (8,448) | 0 (0.2) |

## Learning curve (baseline)

Run number within each task's series; each row pools the n-th run of every task.

| Run # | Runs | Pass | Median uncached tokens | Median total tokens | Median shell cmds | Mean failed checks |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 3 | 0% | 21,496 | 384,171 | 4 | 2 |
| 2 | 3 | 0% | 22,081 | 340,512 | 4 | 2 |
| 3 | 3 | 0% | 19,728 | 359,484 | 6 | 1.67 |
| 4 | 3 | 0% | 18,019 | 440,232 | 8 | 2 |
| 5 | 3 | 0% | 19,729 | 363,676 | 7 | 1.67 |
| 6 | 3 | 0% | 19,502 | 331,867 | 5 | 2 |
| 7 | 3 | 0% | 22,210 | 339,790 | 3 | 2 |
| 8 | 3 | 0% | 19,207 | 443,996 | 8 | 1.67 |
| 9 | 3 | 0% | 21,253 | 339,098 | 5 | 2 |
| 10 | 3 | 0% | 20,159 | 375,563 | 6 | 1.67 |

## Learning curve (meko)

Run number within each task's series; each row pools the n-th run of every task.

| Run # | Runs | Pass | Median uncached tokens | Median total tokens | Median shell cmds | Mean failed checks |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 3 | 0% | 21,337 | 389,080 | 5 | 2 |
| 2 | 3 | 100% | 21,348 | 314,263 | 2 | 0 |
| 3 | 3 | 100% | 24,154 | 279,373 | 3 | 0 |
| 4 | 3 | 100% | 23,424 | 345,862 | 2 | 0 |
| 5 | 3 | 100% | 18,982 | 258,460 | 2 | 0 |
| 6 | 3 | 100% | 20,553 | 310,302 | 3 | 0 |
| 7 | 3 | 100% | 19,777 | 261,790 | 3 | 0 |
| 8 | 3 | 100% | 22,076 | 274,835 | 3 | 0 |
| 9 | 3 | 100% | 22,001 | 313,055 | 3 | 0 |
| 10 | 3 | 100% | 21,270 | 298,365 | 3 | 0 |
