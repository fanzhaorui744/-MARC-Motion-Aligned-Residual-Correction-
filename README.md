# MARC: Motion-Aligned Calibration for Hour-Scale Wearable Inertial Odometry

[![Live Interactive Showcase](https://img.shields.io/badge/Interactive-Project_Page-00896B?style=for-the-badge)](https://fanzhaorui744.github.io/-MARC-Motion-Aligned-Residual-Correction-/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-Repository-0F172A?style=for-the-badge&logo=github)](https://github.com/fanzhaorui744/-MARC-Motion-Aligned-Residual-Correction-)
[![OFFICEIO Long-Horizon](https://img.shields.io/badge/OFFICEIO_All--8-1.42_m_ATE-0284C7?style=for-the-badge)](#officeio-hour-scale-indoor-benchmark)
[![RoNIN 10-Host SOTA](https://img.shields.io/badge/RoNIN_Hosts-10_%2F_10_Improved-0891B2?style=for-the-badge)](#ronin-10-architecture-sota-suite)
[![Suite-IN++ Win Rate](https://img.shields.io/badge/Suite--IN%2B%2B-72.4%25_Win_Rate-7C3AED?style=for-the-badge)](#suite-in-tri-device-phone--watch--earbuds)

Purely inertial human dead reckoning suffers severe heading windup and scale drift over multi-minute and hour-scale walks. **MARC** wraps frozen pre-trained inertial odometry backbones—without altering host weights or requiring cameras, GNSS, UWB, or floorplans—with a lightweight motion-aligned kinematic calibrator and global trajectory consistency refinement.

<p align="center">
  <img src="assets/hero_comparison.png" alt="MARC Hour-Scale Trajectory Comparison" width="100%" />
</p>

## Highlights

- **-82.3% ATE on Hour-Scale Indoor Walks (OFFICEIO)**: Cuts 3-seed All-8 ATE from **8.02 m** (TartanIMU) and **5.18 m** (Phone-Only) down to **1.42 m**, with **0.56% PRE**.
- **-80.1% Long-Horizon Drift (38–59 min)**: Reduces Long-3 ATE from **10.66 m** to **2.12 m**, achieving **15.03 m -> 2.15 m** (3-seed) on the 54.3-minute R5 session and **10.03 m -> 2.75 m** on R8 (58.7 min).
- **10 / 10 RoNIN SOTA Architectures Improved**: Boosts every tested architecture—including **EqNIO O(2)** (**6.44 m -> 5.84 m**, **5.32 m** full-horizon), zero-shot **RoNIN-Pretrained** (**7.24 m -> 6.49 m**), **EfficientNet-B0**, **RoNIN-ResNet18**, **IMUNet**, **MobileNet / V2**, **MnasNet**, **RoNIN-TCN**, and **RoNIN-LSTM**.
- **-74.7% 60s Relative Error vs. CoWear**: Lowers Paired-5 RTE-60s from **1.70 m** to **0.43 m** on multi-device wearable walks.
- **72.4% Unseen-User Win Rate on Suite-IN++**: Improves **92 / 127** held-out tri-device sequences (**4.94 m -> 4.24 m ATE**, **5.40 m -> 4.81 m RTE-60s**) across **8 / 11** completely unseen subjects.

<p align="center">
  <img src="assets/demo_preview.gif" alt="Synchronized Hour-Scale Replay Preview" width="88%" />
</p>

---

## Quantitative Results Overview

<p align="center">
  <img src="assets/benchmark_overview.png" alt="MARC Multi-Benchmark Quantitative Overview" width="100%" />
</p>

### OFFICEIO (8.71 h Continuous Indoor Locomotion)

| Method | All-8 ATE ↓ | Long-3 ATE ↓ | RTE-60s ↓ | PRE (%) ↓ |
| :--- | :---: | :---: | :---: | :---: |
| TartanIMU | 8.02 m | 12.18 m | 1.30 m | 1.99% |
| RoNIN | 5.75 m | 12.34 m | 0.61 m | 1.36% |
| EqNIO | 5.73 m | 11.33 m | 0.56 m | 1.43% |
| Phone-Only Baseline | 5.18 m | 10.66 m | 0.52 m | — |
| Multi-Device Baseline | 3.83 m | 7.72 m | 0.49 m | — |
| **MARC (Ours)** | **1.42 m** | **2.12 m** | **0.47 m** | **0.56%** |

On the paired Smartwatch + Smartphone subset (**Paired-5**), MARC reaches **1.52 m ATE**, **0.43 m RTE-60s** (`-74.7%` vs. CoWear `1.70 m`), and **0.65% PRE**.

---

### RoNIN 10-Architecture SOTA Suite (`test_unseen`, 32 Sequences)

| Architecture | Family | Adaptation | Base ATE ↓ | + MARC ↓ | Full-Horizon ↓ | Δ vs. Base |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **EqNIO (O(2))** | O(2)-Symmetry | Trained Adapter + Backend | 6.44 m | **5.84 m** | **5.32 m** | **-9.4% (-17.4% full)** |
| **RoNIN-Pretrained** | Official ResNet18 | Zero-Training Backend | 7.24 m | **6.49 m** | 6.53 m | **-10.3%** |
| **EfficientNet-B0** | Mobile CNN | Trained Adapter + Backend | 7.33 m | **6.54 m** | **6.49 m** | **-10.8% (-11.5% full)** |
| **RoNIN-ResNet18** | 1D ResNet CNN (512D) | Trained Adapter + Backend | 7.95 m | **6.86 m** | 6.91 m | **-13.7%** |
| **IMUNet** | Depthwise ResNet | Trained Adapter + Backend | 8.53 m | **7.34 m** | **7.32 m** | **-13.9% (-14.1% full)** |
| **MobileNet** | Separable CNN | Trained Adapter + Backend | 8.54 m | **7.44 m** | **7.06 m** | **-12.8% (-17.3% full)** |
| **MnasNet** | NAS Mobile CNN | Trained Adapter + Backend | 8.38 m | **7.65 m** | **7.24 m** | **-8.7% (-13.6% full)** |
| **MobileNetV2** | Mobile Inverted CNN | Trained Adapter + Backend | 8.54 m | **7.89 m** | **7.82 m** | **-7.7% (-8.5% full)** |
| **RoNIN-TCN** | Temporal ConvNet | Trained Adapter + Backend | 10.73 m | **8.28 m** | — | **-22.8%** |
| **RoNIN-LSTM** | Recurrent BiLSTM | Trained Adapter + Backend | 10.29 m | **8.58 m** | — | **-16.7%** |

---

### Suite-IN++ (Tri-Device Phone + Watch + Earbuds)

| Evaluation Cohort | Scale | Base ATE ↓ | + MARC ATE ↓ | Base RTE-60s ↓ | + MARC RTE-60s ↓ | Win Rate |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Standard Test** | 45 sequences | 3.10 m | **2.89 m** | 3.39 m | **3.20 m** | **65.9%** |
| **Unseen Users (5-Fold CV)** | 127 seq · 11 subjects | 4.94 m | **4.24 m** | 5.40 m | **4.81 m** | **72.4% (92 / 127)** |

---

## Interactive Showcase & Local Preview

- **Online Project Page**: [MARC Interactive Showcase](https://fanzhaorui744.github.io/-MARC-Motion-Aligned-Residual-Correction-/)
- **Direct Local Open**: Double-click `index.html` in any modern browser (offline JS data bundles are included automatically for `file://`).
- **Local HTTP Server** (optional):

```bash
python -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) to explore the Light/Dark scientific interface, Side-by-Side Error Heatmap mode, 10-Architecture RoNIN suite toggles, and interactive 38–59 minute drift curves.

---

## Citation

If you find **MARC** or our interactive benchmark explorer helpful in your research, please cite:

```bibtex
@misc{marc2026inertial,
  title  = {MARC: Motion-Aligned Calibration for Hour-Scale Wearable Inertial Odometry},
  year   = {2026},
  url    = {https://github.com/fanzhaorui744/-MARC-Motion-Aligned-Residual-Correction-}
}
```
