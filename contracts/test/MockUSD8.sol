// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Minimal test stand-in for tUSD8: a plain ERC20 with 6 decimals
///         and an open mint, for unit tests only. Written from scratch;
///         it does not implement permit / EIP-3009 (the fork tests cover
///         the real token's behaviour instead).
contract MockUSD8 is ERC20 {
    constructor() ERC20("Mock USD8", "mUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
