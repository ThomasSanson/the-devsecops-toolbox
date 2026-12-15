# When Ubuntu's package server sends a list of the wrong size, the image build tries again

**Feature:** Trusting the installer on a fresh machine

<a name="storyboard-result"></a>

> [!tip] PASSED
> 2 steps · 1 frames

**On this page**

[Result](#storyboard-result) · [Replay and source](#storyboard-replay)

<table width="100%">
<tr>
<th width="50%">

**2. Then the script says the first try failed, and the second gets the package list**

</th>
<th width="50%">



</th>
</tr>
<tr>
<td width="50%" valign="top">

[![Then the script says the first try failed, and the second gets the package list](../../screenshots/base/01-install/apt-update-retry/apt-update-retry-second-try.webp)](../../screenshots/base/01-install/apt-update-retry/apt-update-retry-second-try.webp)

The developer runs the script that both test images run when they are built. apt refuses the first list, and one line says that try 1 of 5 failed. The second try comes 2 seconds later here, 10 in a build, and passes: apt now knows hello 1.0.
Before issue \#405, the build stopped on that first error, and the job failed before its first test.

`sh .config/apt/update.sh && apt-cache policy hello`

</td>
<td width="50%" valign="top">



</td>
</tr>
</table>

<a name="storyboard-replay"></a>

<details>
<summary>Replay this scenario · source and checks</summary>

```shell
task test -- --grep "@apt-update-retry"
```

**Source**

```text
project/tests/e2e/features/01-install/fresh-machine.feature
```

Each screenshot is compared pixel by pixel with a reviewed reference image (tolerance: 0).

</details>
